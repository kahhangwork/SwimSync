
import { buildAttendanceRows, type AttendanceRow, type ScreenSaw } from "@/lib/attendancePayload";
import { attendanceSaveErrorMessage, changedMeanwhile } from "@/lib/attendanceSaveError";
import { mayHaveIssuedCreditNote } from "@/lib/creditNoteEmail";
import type { Enums, Json } from "@/lib/database.overrides";

export type SaveEntry = {
  studentId: string;
  status: Enums<"attendance_status">;
  prevStatus: string | null;
  notice?: string | null;
};

const sawOf = (e: SaveEntry): ScreenSaw =>
  e.prevStatus === null ? { status: null, notice: e.notice ?? null } : { status: e.prevStatus };

export type SaveError = { code?: string; message: string };

export type SaveDeps = {
  findSession(classId: string, date: string): Promise<{ id: string } | null>;
  insertSession(classId: string, date: string): Promise<{ id: string } | { error: SaveError }>;
  upsertAttendance(rows: AttendanceRow[]): Promise<{ error: SaveError | null }>;
  insertAudit(row: {
    actor_id: string;
    action: string;
    entity_type: string;
    entity_id: string;
    new_value: Json;
  }): Promise<{ error: SaveError | null }>;
  notifyCreditNote(sessionId: string): Promise<void>;
};

export type SaveResult =
  | { ok: true; sessionId: string | null; sent: number; emailed: boolean }
  | { ok: false; step: "session" | "upsert" | "audit"; message: string }
  | { ok: false; step: "changed"; code: string | undefined; message: string; sessionId: string };

export function rowsToSend(entries: readonly SaveEntry[]): SaveEntry[] {
  return entries.filter((e) => e.prevStatus === null || e.prevStatus !== e.status);
}

export async function saveAdminAttendance(input: {
  deps: SaveDeps;
  classId: string;
  date: string;
  actorProfileId: string;
  knownSessionId: string | null;
  entries: readonly SaveEntry[];
}): Promise<SaveResult> {
  const { deps, classId, date, actorProfileId, knownSessionId } = input;

  const changed = rowsToSend(input.entries);
  if (changed.length === 0) {
    return { ok: true, sessionId: knownSessionId, sent: 0, emailed: false };
  }

  let sessionId = knownSessionId;
  if (!sessionId) {
    const existing = await deps.findSession(classId, date);
    sessionId = existing?.id ?? null;
  }
  if (!sessionId) {
    const created = await deps.insertSession(classId, date);
    if ("error" in created) {
      sessionId = (await deps.findSession(classId, date))?.id ?? null;
      if (!sessionId) return { ok: false, step: "session", message: created.error.message };
    } else sessionId = created.id;
  }

  const rows = buildAttendanceRows(
    sessionId,
    actorProfileId,
    changed.map((e) => ({ studentId: e.studentId, status: e.status, saw: sawOf(e) }))
  );
  const { error: upsertError } = await deps.upsertAttendance(rows);
  if (upsertError) {
    const mapped = attendanceSaveErrorMessage(upsertError.code, upsertError.message, "admin");
    const message =
      ["CN001", "PV003", "PV004", "TR004"].includes(upsertError.code ?? "")
        ? mapped
        : upsertError.message || mapped;
    if (changedMeanwhile(upsertError.code)) return { ok: false, step: "changed", code: upsertError.code, message, sessionId };
    return { ok: false, step: "upsert", message };
  }

  const { error: auditError } = await deps.insertAudit({
    actor_id: actorProfileId,
    action: "attendance_saved",
    entity_type: "lesson_session",
    entity_id: sessionId,
    new_value: {
      class_id: classId,
      date,
      student_count: changed.length,
      actor_role: "admin",
    },
  });

  const before: Record<string, string | null> = {};
  const after: Record<string, string | null> = {};
  for (const e of changed) {
    before[e.studentId] = e.prevStatus;
    after[e.studentId] = e.status;
  }
  const emailed = mayHaveIssuedCreditNote(before, after);
  if (emailed) await deps.notifyCreditNote(sessionId);

  if (auditError) {
    return {
      ok: false,
      step: "audit",
      message:
        `Attendance was saved, but the audit entry was refused (${auditError.message}). ` +
        `The marks are in; the change history will not show this save.`,
    };
  }

  return { ok: true, sessionId, sent: rows.length, emailed };
}
