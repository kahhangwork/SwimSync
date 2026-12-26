import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { permissionsFromRows } from "@/lib/permissions";
import type { RosterRow } from "../types";

const h = vi.hoisted(() => ({ terms: vi.fn(), decisions: vi.fn(), record: vi.fn(), undo: vi.fn(), reasons: vi.fn(), email: vi.fn(), perms: {} as unknown }));
const active = vi.hoisted(() => ({ enabled: false, review: vi.fn(), waivers: vi.fn(), record: vi.fn(), withdraw: vi.fn() }));
vi.mock("@/components/LessonReview", () => ({ useLessonReview: () => active }));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => ({ tenantId: "t1", perms: h.perms }) }));
vi.mock("@/lib/chargeTerms.repo", () => ({ readChargeTerms: h.terms }));
const links = vi.hoisted(() => ({ from: vi.fn(), select: vi.fn(), eq: vi.fn(), in: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: links }));
vi.mock("../dao/missedLessons.repo", async (original) => ({
  ...await original<typeof import("../dao/missedLessons.repo")>(), readDecisions: h.decisions,
}));
vi.mock("../dao/lessonDetail.rpc", () => ({
  recordAbsenceMessage: h.record, undoAbsenceCharge: h.undo, readUndoReasons: h.reasons, emailCreditNotes: h.email,
  readLessonWaivers: active.waivers, recordAbsenceNotice: active.record, withdrawAbsenceNotice: active.withdraw,
}));

import { useAbsenceNotices } from "../domain/useAbsenceNotices";
import { useMissedLessons } from "../domain/useMissedLessons";
import { MissedLessonActions, MissedLessonTag } from "./MissedLessonActions";
import { MissedLessonModal } from "./MissedLessonModal";

const roster = [{ studentId: "ava", name: "Ava", kind: "enrolled", bookingId: null, expected: true, prev: "absent" }] as RosterRow[];
const reload = vi.fn();
const say = vi.fn();
const labels = new Map([["ava", "Ava"]]);
const localLink = { student_id: "ava", parents: { parent_tenants: [{ tenant_id: "t1" }] } };

function Page({ correction = false }: { correction?: boolean }) {
  const ml = useMissedLessons({ classId: "c1", date: "2026-12-20", ld: { sessionId: "s1", roster, reload, dirty: false }, setSaveMsg: say });
  return (
    <>
      <MissedLessonTag row={roster[0]} ml={ml} />
      {correction && <button disabled={!ml.canCorrect} onClick={() => ml.ask("correct", roster[0])}>Correct holiday</button>}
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
  links.from.mockReturnValue(links);
  links.select.mockReturnValue(links);
  links.eq.mockReturnValue(links);
  links.in.mockResolvedValue({ data: [localLink], count: 1, error: null });
  roster[0].prev = "absent";
  active.enabled = false;
  active.waivers.mockResolvedValue({ data: [], count: 0, error: null });
  active.review.mockResolvedValue({ confirmed: true, error: null });
  h.perms = permissionsFromRows([{ area: "operations", level: "edit" }, { area: "billing", level: "edit" }]);
  h.terms.mockResolvedValue({ data: { id: 1, enabled: true, notice_hours: 4 }, error: null });
  h.decisions.mockResolvedValue({ data: [{ student_id: "ava", reason: "charged_adhoc", deadline: "2026-12-20T05:00:00Z" }], count: 1, error: null });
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

it("reviews a Present waiver at a school without missed lesson charges, then notifies and reloads", async () => {
  active.enabled = true;
  roster[0].prev = "present";
  h.terms.mockResolvedValue({ data: null, error: null });
  h.decisions.mockResolvedValue({ data: [], count: 0, error: null });
  await open();
  expect(links.from).toHaveBeenCalledWith("parent_students");
  expect(links.select).toHaveBeenCalledWith("student_id, parents!inner(parent_tenants!inner(tenant_id))", { count: "exact" });
  expect(links.eq).toHaveBeenCalledWith("parents.parent_tenants.tenant_id", "t1");
  expect(links.in).toHaveBeenCalledWith("student_id", ["ava"]);
  await press("Waive charge: Ava");
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "   " } });
  expect(button("Review changes").disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: " Short lesson " } });
  expect(active.review).not.toHaveBeenCalled();
  await press("Review changes");
  expect(active.review.mock.calls).toEqual([["waive", { session: "s1", student: "ava", reason: "Short lesson" }]]);
  expect(h.email.mock.calls).toEqual([["s1"]]);
  expect(reload).toHaveBeenCalledTimes(1);
  expect(h.undo).not.toHaveBeenCalled();
});

it.each([
  ["no parent", { data: [], count: 0, error: null }],
  ["different school", { data: [{ ...localLink, parents: { parent_tenants: [{ tenant_id: "t2" }] } }], count: 1, error: null }],
  ["partial list", { data: [localLink], count: 2, error: null }],
  ["unreadable links", { data: null, count: null, error: { message: "Offline" } }],
])("withholds a Present waiver without a verified school link (%s)", async (_, answer) => {
  active.enabled = true;
  roster[0].prev = "present";
  links.in.mockResolvedValue(answer);
  await open();
  expect(screen.queryByRole("button", { name: "Waive charge: Ava" })).toBeNull();
});

it("reviews a missed charge without message time, keeping the reason on cancellation or refusal", async () => {
  active.enabled = true;
  active.review.mockResolvedValueOnce({ confirmed: false, error: null }).mockResolvedValueOnce({ confirmed: false, error: "Review again." });
  await open();
  expect(screen.queryByRole("button", { name: /Message time|Undo charge/ })).toBeNull();
  await press("Waive charge: Ava");
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Ill" } });
  await press("Review changes");
  expect(screen.getByDisplayValue("Ill")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  await press("Review changes");
  expect(screen.getByRole("alert").textContent).toContain("Review again.");
  expect(screen.getByDisplayValue("Ill")).toBeTruthy();
  for (const fn of [reload, h.email, h.record, h.undo]) expect(fn).not.toHaveBeenCalled();
});

it("a waiver survives a correction to Present and reversing it requires its exact id and a reason", async () => {
  active.enabled = true;
  roster[0].prev = "present";
  h.perms = permissionsFromRows([{ area: "operations", level: "view" }, { area: "packages", level: "edit" }]);
  active.waivers.mockResolvedValue({ data: [{ student_id: "ava", waiver_id: "new-waiver" }], count: 1, error: null });
  await open();
  expect(active.waivers.mock.calls).toEqual([["t1", "s1"]]);
  expect(screen.getByText("Charge waived")).toBeTruthy();
  await press("Reverse waiver: Ava");
  expect(button("Review changes").disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Wrong date" } });
  await press("Review changes");
  expect(active.review.mock.calls).toEqual([["reverse", { session: "s1", student: "ava", reason: "Wrong date", waiver: "new-waiver" }]]);
  expect(reload).toHaveBeenCalledTimes(1);
});

it("withholds actions when the waiver list is incomplete", async () => {
  active.enabled = true;
  active.waivers.mockResolvedValue({ data: [], count: 1, error: null });
  await open();
  expect(active.waivers).toHaveBeenCalled();
  expect(screen.queryAllByRole("button")).toEqual([]);
});

it("withholds actions and charge labels when the decision read is incomplete", async () => {
  active.enabled = true;
  h.decisions.mockResolvedValue({ data: [{ student_id: "ava", reason: "charged_adhoc", deadline: null }], count: 2, error: null });
  await open();
  expect(h.decisions).toHaveBeenCalled();
  expect(screen.queryByText("Missed without notice, charged")).toBeNull();
  expect(screen.queryAllByRole("button")).toEqual([]);
});

it("Operations alone cannot review money", async () => {
  active.enabled = true;
  h.perms = permissionsFromRows([{ area: "operations", level: "edit" }]);
  await open();
  expect(screen.queryAllByRole("button")).toEqual([]);
  expect(active.waivers).not.toHaveBeenCalled();
  expect(links.from).not.toHaveBeenCalled();
});

it("Operations cannot record or withdraw a parent's notice when reviews are enabled", async () => {
  active.enabled = true;
  const ld = {
    notices: new Map([["ava", { id: "past", received_at: "2026-12-20T05:00:00Z" }]]),
    roster, refreshNotices: vi.fn(), fillsAbsent: false, table: { labels },
  } as unknown as Parameters<typeof useAbsenceNotices>[0]["ld"];
  const { result } = renderHook(() => useAbsenceNotices({ classId: "c1", date: "2026-12-20", ld, setSaveMsg: say }));
  expect(result.current.canRecord).toBe(false);
  await act(async () => {
    await result.current.recordNotice(roster[0]);
    await result.current.undoNotice(roster[0]);
  });
  expect(active.record).not.toHaveBeenCalled();
  expect(active.withdraw).not.toHaveBeenCalled();
});

it("only an Operations editor can withdraw a historical school notice before attendance is saved", async () => {
  active.enabled = true;
  const row = { ...roster[0], prev: null };
  active.withdraw.mockResolvedValue({ error: null });
  const notices = new Map([["ava", { id: "old", received_at: "2026-12-20T05:00:00Z", source: "school" }]]);
  const ld = {
    notices, roster: [row], refreshNotices: vi.fn().mockResolvedValue(new Map()), fillsAbsent: false, table: { labels },
  } as unknown as Parameters<typeof useAbsenceNotices>[0]["ld"];
  const { result, rerender } = renderHook(() => useAbsenceNotices({ classId: "c1", date: "2026-12-20", ld, setSaveMsg: say }));
  await act(async () => {
    await result.current.recordNotice(row);
    await result.current.undoNotice(row);
  });
  expect(active.record).not.toHaveBeenCalled();
  expect(active.withdraw.mock.calls).toEqual([["old"]]);
  expect(ld.refreshNotices).toHaveBeenCalledTimes(1);
  await act(async () => { await result.current.undoNotice(roster[0]); });
  notices.get("ava")!.source = "parent";
  await act(async () => { await result.current.undoNotice(row); });
  notices.get("ava")!.source = "school";
  h.perms = permissionsFromRows([{ area: "operations", level: "view" }]);
  rerender();
  await act(async () => { await result.current.undoNotice(row); });
  expect(active.withdraw.mock.calls).toEqual([["old"]]);
});

it("a paid trial can be waived but an uncharged absence cannot", async () => {
  active.enabled = true;
  h.decisions.mockResolvedValue({ data: [], count: 0, error: null });
  roster[0].prev = "trial_paid";
  await open();
  expect(button("Waive charge: Ava")).toBeTruthy();
  cleanup();
  roster[0].prev = "absent";
  h.decisions.mockResolvedValue({ data: [{ student_id: "ava", reason: "notice_in_time", deadline: null }], count: 1, error: null });
  await open();
  expect(screen.getByText("Not charged")).toBeTruthy();
  expect(screen.queryAllByRole("button")).toEqual([]);
});

it("changing a saved mark to a holiday requires a reason and the reviewed correction", async () => {
  active.enabled = true;
  h.perms = permissionsFromRows([{ area: "operations", level: "edit" }]);
  roster[0].prev = "present";
  render(<Page correction />);
  await press("Correct holiday");
  expect(button("Review changes").disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: " School closed " } });
  await press("Review changes");
  expect(active.review.mock.calls).toEqual([["correct", { session: "s1", student: "ava", status: "holiday", reason: "School closed" }]]);
  expect(h.email.mock.calls).toEqual([["s1"]]);
  expect(reload).toHaveBeenCalledTimes(1);
});

it("replacing a holiday requires a mark and preserves it across refusal", async () => {
  active.enabled = true;
  roster[0].prev = "holiday";
  active.review.mockResolvedValueOnce({ confirmed: false, error: "Ask Billing." });
  render(<Page correction />);
  await press("Correct holiday");
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Swam" } });
  expect(button("Review changes").disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Correct mark"), { target: { value: "present" } });
  await press("Review changes");
  expect(active.review.mock.calls).toEqual([["correct", { session: "s1", student: "ava", status: "present", reason: "Swam" }]]);
  expect(screen.getByRole("alert").textContent).toContain("Ask Billing.");
  expect(screen.getByLabelText("Correct mark")).toHaveProperty("value", "present");
  expect(reload).not.toHaveBeenCalled();
  expect(h.email).not.toHaveBeenCalled();
  await press("Review changes");
  expect(reload).toHaveBeenCalledTimes(1);
});

it("billing edit alone cannot correct a holiday", async () => {
  active.enabled = true;
  h.perms = permissionsFromRows([{ area: "operations", level: "view" }, { area: "billing", level: "edit" }]);
  roster[0].prev = "holiday";
  render(<Page correction />);
  await act(async () => {});
  expect(button("Correct holiday").disabled).toBe(true);
});
