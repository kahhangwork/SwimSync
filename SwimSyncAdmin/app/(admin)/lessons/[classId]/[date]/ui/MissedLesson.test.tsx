import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { permissionsFromRows } from "@/lib/permissions";
import type { RosterRow } from "../types";

const h = vi.hoisted(() => ({ terms: vi.fn(), decisions: vi.fn(), record: vi.fn(), undo: vi.fn(), reasons: vi.fn(), email: vi.fn(), perms: {} as unknown }));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => ({ tenantId: "t1", perms: h.perms }) }));
vi.mock("@/lib/chargeTerms.repo", () => ({ readChargeTerms: h.terms }));
vi.mock("../dao/missedLessons.repo", () => ({ readDecisions: h.decisions }));
vi.mock("../dao/lessonDetail.rpc", () => ({ recordAbsenceMessage: h.record, undoAbsenceCharge: h.undo, readUndoReasons: h.reasons, emailCreditNotes: h.email }));

import { useMissedLessons } from "../domain/useMissedLessons";
import { MissedLessonActions, MissedLessonTag } from "./MissedLessonActions";
import { MissedLessonModal } from "./MissedLessonModal";

const roster = [{ studentId: "ava", name: "Ava", kind: "enrolled", bookingId: null, expected: true, prev: "absent" }] as RosterRow[];
const reload = vi.fn();
const say = vi.fn();
const labels = new Map([["ava", "Ava"]]);

function Page() {
  const ml = useMissedLessons({ classId: "c1", date: "2026-12-20", ld: { sessionId: "s1", roster, reload }, setSaveMsg: say });
  return (
    <>
      <MissedLessonTag row={roster[0]} ml={ml} />
      <MissedLessonActions row={roster[0]} name="Ava" cancelled={false} disabled={false} ml={ml} />
      <MissedLessonModal ml={ml} labels={labels} />
    </>
  );
}

const open = async () => { render(<Page />); await act(async () => {}); };
const press = async (name: string) => { fireEvent.click(screen.getByRole("button", { name })); await act(async () => {}); };
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

beforeEach(() => {
  vi.resetAllMocks();
  h.perms = permissionsFromRows([{ area: "operations", level: "edit" }, { area: "billing", level: "edit" }]);
  h.terms.mockResolvedValue({ data: { id: 1, enabled: true, notice_hours: 4 }, error: null });
  h.decisions.mockResolvedValue({ data: [{ student_id: "ava", reason: "charged_adhoc", deadline: "2026-12-20T05:00:00Z" }], error: null });
  h.reasons.mockResolvedValue({ data: [{ student_id: "ava", undone_reason: "Was in hospital" }], error: null });
  h.undo.mockResolvedValue({ error: null });
  h.record.mockResolvedValue({ error: null });
});

it("undoes a charge only with a reason, then asks for the credit note email", async () => {
  await open();
  expect(screen.getByText("Missed without notice, charged")).toBeTruthy();
  await press("Undo charge: Ava");
  expect(button("Undo charge").disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: " Was in hospital " } });
  await press("Undo charge");
  expect(h.undo.mock.calls).toEqual([["s1", "ava", "Was in hospital"]]);
  expect(h.email.mock.calls).toEqual([["s1"]]);
  expect(reload).toHaveBeenCalledTimes(1);
});

it("shows staff why a charge was removed", async () => {
  h.decisions.mockResolvedValue({ data: [{ student_id: "ava", reason: "undone", deadline: "2026-12-20T05:00:00Z" }], error: null });
  await open();
  expect(screen.getByText("Charge removed").closest("[title]")?.getAttribute("title")).toBe("Was in hospital");
});

it("a school that switched the charge off is not asked for a message time on a new absence, only on one it charged", async () => {
  h.terms.mockResolvedValue({ data: { id: 2, enabled: false, notice_hours: 4 }, error: null });
  await open();
  expect(button("Message time: Ava")).toBeTruthy();
  cleanup();
  h.decisions.mockResolvedValue({ data: [{ student_id: "ava", reason: "setting_off", deadline: null }], error: null });
  await open();
  expect(screen.queryByRole("button", { name: "Message time: Ava" })).toBeNull();
});

it("keeps the box open with the reason when the server refuses", async () => {
  h.undo.mockResolvedValue({ error: { code: "AB002", message: "this lesson is not charged any more. Reload the page" } });
  await open();
  await press("Undo charge: Ava");
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Ill" } });
  await press("Undo charge");
  expect(screen.getByRole("alert").textContent).toContain("not charged any more");
  expect([reload.mock.calls.length, h.email.mock.calls.length]).toEqual([0, 0]);
});

it("a message that came too late needs no reason and sends no email", async () => {
  await open();
  await press("Message time: Ava");
  fireEvent.change(screen.getByLabelText("Message arrived"), { target: { value: "2026-12-20T15:00" } });
  await press("Save");
  expect(h.record.mock.calls).toEqual([["ava", "c1", "2026-12-20", "2026-12-20T15:00:00+08:00", ""]]);
  expect(h.email).not.toHaveBeenCalled();
});

it("a message in time asks why, because it removes the charge", async () => {
  await open();
  await press("Message time: Ava");
  fireEvent.change(screen.getByLabelText("Message arrived"), { target: { value: "2026-12-20T09:00" } });
  expect(button("Save").disabled).toBe(true);
  fireEvent.change(screen.getByLabelText(/^Reason/), { target: { value: "Found the WhatsApp" } });
  await press("Save");
  expect(h.record.mock.calls[0].at(-1)).toBe("Found the WhatsApp");
  expect(h.email).toHaveBeenCalledTimes(1);
});

it("shows nothing new for a school that doesn't charge", async () => {
  h.terms.mockResolvedValue({ data: null, error: null });
  h.decisions.mockResolvedValue({ data: [], error: null });
  await open();
  expect(screen.queryAllByRole("button")).toEqual([]);
});
