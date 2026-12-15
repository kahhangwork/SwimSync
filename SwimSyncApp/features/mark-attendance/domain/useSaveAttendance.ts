import { useState } from "react";
import type { MutableRefObject } from "react";
import { useAppStore } from "@/store/useAppStore";
import { buildAttendanceRows } from "@/lib/attendancePayload";
import { attendanceSaveErrorMessage } from "@/lib/attendanceSaveError";
import { resolveSessionForDate, type ResolvedSession } from "@/lib/attendanceSession";
import { mayHaveIssuedCreditNote } from "@/lib/creditNoteEmail";
import type { AttState, DBStatus, StudentRow } from "../types";
import { toDBStatus } from "./attendanceStatus";
import {
  createSession,
  deleteAbsences,
  insertAuditLog,
  loadCoachRecord,
  loadSessionId,
  upsertAbsences,
  upsertAttendance,
} from "../dao/markAttendance.repo";
import { notifyCreditNotes } from "../dao/markAttendance.rpc";

export function useSaveAttendance({
  id,
  date,
  students,
  attendance,
  resolved,
  setResolved,
  shadowsHere,
  loadedStatuses,
  leaveScreen,
}: {
  id: string;
  date: string;
  students: StudentRow[];
  attendance: Record<string, AttState>;
  resolved: ResolvedSession | null;
  setResolved: (r: ResolvedSession | null) => void;
  shadowsHere: { coach_id: string; name: string; present: boolean }[];
  loadedStatuses: MutableRefObject<Record<string, DBStatus | null>>;
  leaveScreen: () => void;
}) {
  const session = useAppStore((s) => s.session);
  const showToast = useAppStore((s) => s.showToast);
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    for (const student of students) {
      const state = attendance[student.id];
      if (state?.top === "holiday") continue;
      if (!state || state.top === "unmarked") {
        showToast(`Please mark attendance for ${student.full_name}.`, "error");
        return;
      }
      if (toDBStatus(state.top, state.sub) === null) {
        showToast(
          `Please select a sub-type for ${student.full_name}.`,
          "error"
        );
        return;
      }
    }

    setSaving(true);

    const { data: coach } = await loadCoachRecord(session!.id);

    if (!coach) {
      showToast("Could not find coach record.", "error");
      setSaving(false);
      return;
    }

    const decision = resolveSessionForDate(resolved, date);
    let finalSessionId =
      decision.kind === "use" ? decision.sessionId : null;

    if (decision.kind === "stale") {
      const { data: existingSession } = await loadSessionId(id, date);
      finalSessionId = existingSession?.id ?? null;
    }

    if (!finalSessionId) {
      const { data: newSession, error: sessionError } = await createSession(id, date);

      if (sessionError || !newSession) {
        showToast("Could not create session record.", "error");
        setSaving(false);
        return;
      }

      finalSessionId = newSession.id;
    }

    if (!finalSessionId) {
      showToast("Could not create session record.", "error");
      setSaving(false);
      return;
    }

    setResolved({ date, sessionId: finalSessionId });

    const rows = buildAttendanceRows(
      finalSessionId,
      session!.id,
      students
        .filter((student) => attendance[student.id].top !== "holiday")
        .map((student) => ({
          studentId: student.id,
          status: toDBStatus(
            attendance[student.id].top,
            attendance[student.id].sub
          )!,
        }))
    );

    const { error: upsertError } = await upsertAttendance(rows);

    if (upsertError) {
      const { code, message } = upsertError as { code?: string; message?: string };
      showToast(attendanceSaveErrorMessage(code, message), "error");
      setSaving(false);
      return;
    }

    if (shadowsHere.length > 0) {
      const absent = shadowsHere.filter((sh) => !sh.present);
      const present = shadowsHere.filter((sh) => sh.present);

      const [delRes, insRes] = await Promise.all([
        present.length > 0
          ? deleteAbsences(finalSessionId, present.map((sh) => sh.coach_id))
          : Promise.resolve({ error: null }),
        absent.length > 0
          ? upsertAbsences(
              absent.map((sh) => ({
                lesson_session_id: finalSessionId,
                coach_id: sh.coach_id,
                tenant_id: "00000000-0000-0000-0000-000000000000",
                marked_by: session!.id,
              }))
            )
          : Promise.resolve({ error: null }),
      ]);

      if (delRes.error || insRes.error) {
        showToast(
          `Attendance saved, but the coaches-present list did not: ${
            (delRes.error ?? insRes.error)?.message ?? "unknown error"
          }`,
          "error"
        );
      }
    }

    await insertAuditLog({
      actor_id: session!.id,
      action: "attendance_saved",
      entity_type: "lesson_session",
      entity_id: finalSessionId,
      new_value: {
        class_id: id,
        date,
        student_count: students.length,
      },
    });

    const savedStatuses = Object.fromEntries(
      rows.map((r) => [r.student_id, r.status as string | null])
    );
    if (mayHaveIssuedCreditNote(loadedStatuses.current, savedStatuses)) {
      await notifyCreditNotes(finalSessionId);
    }

    setSaving(false);
    showToast("Attendance saved.", "success");
    leaveScreen();
  }

  return { saving, handleSave };
}
