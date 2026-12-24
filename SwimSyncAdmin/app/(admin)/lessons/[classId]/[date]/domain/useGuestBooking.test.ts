import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, type Mock, vi } from "vitest";
import type { ClassInfo, EligibleKid, RosterRow } from "../types";
import { useGuestBooking } from "./useGuestBooking";

let trial: Mock;
let makeup: Mock;
let cancelTrial: Mock;
let cancelMakeup: Mock;
vi.mock("../dao/lessonDetail.rpc", () => ({
  cancelTrialBooking: (...args: unknown[]) => cancelTrial(...args),
  cancelMakeupBooking: (...args: unknown[]) => cancelMakeup(...args),
  bookTrial: (...args: unknown[]) => trial(...args),
  bookMakeup: (...args: unknown[]) => makeup(...args),
}));

beforeEach(() => {
  cancelTrial = vi.fn().mockResolvedValue({ error: null });
  cancelMakeup = vi.fn().mockResolvedValue({ error: null });
  trial = vi.fn().mockResolvedValue({ error: null });
  makeup = vi.fn().mockResolvedValue({ error: null });
});

const cls: ClassInfo = {
  id: "target", title: "Pool", day_of_week: "monday", start_time: "09:00", end_time: "10:00",
  location_name: "Test", coach_id: "coach", category_id: "group", colour: null,
  capacity: 10, is_active: true, deactivated_at: null,
};
const home = { id: "home", title: "Lane", category_id: "group", day_of_week: "monday" as const, start_time: "07:00" };
const kid: EligibleKid = { id: "kid", full_name: "Test child", date_of_birth: "2019-02-03", home_classes: [home], home_class_titles: ["Lane"] };

function selected(kind: "trial" | "makeup", initial = kid) {
  const input = {
    classId: cls.id, cls, date: "2026-09-14",
    kids: kind === "trial" ? [] : [initial],
    trialKids: kind === "trial" ? [{ id: kid.id, full_name: kid.full_name, date_of_birth: kid.date_of_birth }] : [],
    reload: vi.fn(), setSaveMsg: vi.fn(),
  };
  const hook = renderHook(useGuestBooking, { initialProps: input });
  act(() => {
    hook.result.current.setBookKind(kind);
    hook.result.current.setBookKid(kid.id);
  });
  return { ...hook, input };
}

it.each(["trial", "makeup"] as const)("rejects a stale %s selection after reload", async kind => {
  const { result, rerender, input } = selected(kind);
  rerender({ ...input, kids: [], trialKids: [] });
  await act(async () => { await result.current.requestBook(); });
  expect(trial).not.toHaveBeenCalled();
  expect(makeup).not.toHaveBeenCalled();
  expect(result.current.bookError).toBe("Choose a child.");
});

it.each([{ ...home, id: cls.id }, { ...home, category_id: "other" }])(
  "rejects an existing child whose only home class is now ineligible %j", async next => {
    const { result, rerender, input } = selected("makeup");
    rerender({ ...input, kids: [{ ...kid, home_classes: [next] }] });
    await act(async () => { await result.current.requestBook(); });
    expect(makeup).not.toHaveBeenCalled();
    expect(result.current.bookError).toBe("Choose a child.");
  }
);

it("rejects a previously selected home that no longer matches the category", async () => {
  const second = { ...home, id: "second" };
  const { result, rerender, input } = selected("makeup", { ...kid, home_classes: [home, second] });
  act(() => result.current.setBookHome(home.id));
  rerender({ ...input, kids: [{ ...kid, home_classes: [{ ...home, category_id: "other" }, second] }] });
  await act(async () => { await result.current.requestBook(); });
  expect(makeup).not.toHaveBeenCalled();
  expect(result.current.bookError).toBe("Choose which class this make-up replaces.");
});

it("preserves child and class search for an eligible make-up", async () => {
  const { result, input } = selected("makeup");
  act(() => result.current.setBookQuery("CHILD lane"));
  expect(result.current.makeupCandidates).toEqual([kid]);
  await act(async () => { await result.current.requestBook(); });
  expect(makeup).toHaveBeenCalledWith(cls.id, input.date, kid.id, home.id);
  expect(input.reload).toHaveBeenCalledOnce();
});

it("still books a current trial selection", async () => {
  const { result, input } = selected("trial");
  await act(async () => { await result.current.requestBook(); });
  expect(trial).toHaveBeenCalledWith(cls.id, input.date, kid.id);
  expect(input.reload).toHaveBeenCalledOnce();
});

it("does not silently substitute a different home when a selected home disappeared", async () => {
  const next = { ...home, id: "next" };
  const { result, rerender, input } = selected("makeup", { ...kid, home_classes: [home, next] });
  act(() => result.current.setBookHome(home.id));
  rerender({ ...input, kids: [{ ...kid, home_classes: [next] }] });
  await act(async () => { await result.current.requestBook(); });
  expect(makeup).not.toHaveBeenCalled();
  expect(result.current.bookKid).toBe("");
  expect(result.current.bookHome).toBe("");
});

function guest(kind: "trial" | "makeup"): RosterRow {
  return { kind, studentId: kid.id, name: kid.full_name, bookingId: "guest", expected: true, prev: null };
}

it.each(["book", "cancel"] as const)("blocks both requests during a pending %s even within one event", async action => {
  const { result, input } = selected("trial");
  const rpc = action === "book" ? trial : cancelTrial;
  const other = action === "book" ? cancelTrial : trial;
  let finish!: () => void;
  rpc.mockImplementation(() => new Promise(resolve => { finish = () => resolve({ error: null }); }));
  const calls: (Promise<void> | undefined)[] = [];
  act(() => {
    const book = () => result.current.requestBook();
    const cancel = () => result.current.cancelBooking(guest("trial"));
    const first = action === "book" ? book : cancel;
    calls.push(first(), first(), action === "book" ? cancel() : book());
  });
  expect(result.current.bookBusy).toBe(true);
  expect(rpc).toHaveBeenCalledOnce();
  expect(other).not.toHaveBeenCalled();
  expect(input.reload).not.toHaveBeenCalled();
  await act(async () => { finish(); await Promise.all(calls); });
  expect(result.current.bookBusy).toBe(false);
  expect(input.reload).toHaveBeenCalledOnce();
});

it.each(["book", "cancel"] as const)("reports returned and rejected %s failures and permits a retry", async action => {
  const { result, input } = selected("makeup");
  const rpc = action === "book" ? makeup : cancelMakeup;
  rpc.mockResolvedValueOnce({ error: { message: "Refused" } }).mockRejectedValueOnce(new Error("Offline"));
  const submit = async () => {
    if (action === "book") await result.current.requestBook();
    else await result.current.cancelBooking(guest("makeup"));
  };
  for (let i = 0; i < 2; i++) {
    await act(submit);
    expect(result.current.bookBusy).toBe(false);
    expect(input.reload).not.toHaveBeenCalled();
    if (action === "book") expect(result.current.bookError).toBeTruthy();
    else expect(input.setSaveMsg).toHaveBeenCalledTimes(i + 1);
  }
  await act(submit);
  expect(rpc).toHaveBeenCalledTimes(3);
  expect(result.current.bookBusy).toBe(false);
  expect(input.reload).toHaveBeenCalledOnce();
});

it("blocks a selected home if the class labels become indistinguishable", async () => {
  const other = { ...home, id: "second" };
  const { result, rerender, input } = selected("makeup", { ...kid, home_classes: [home, { ...other, title: "Pool" }] });
  act(() => result.current.setBookHome(home.id));
  rerender({ ...input, kids: [{ ...kid, home_classes: [home, other] }] });
  await act(async () => { await result.current.requestBook(); });
  expect(makeup).not.toHaveBeenCalled();
  expect(result.current.choices).toBeNull();
});

it.each(["trial", "makeup"] as const)("tells a %s child from a namesake in the other list", (kind) => {
  const { result, rerender, input } = selected(kind);
  expect(result.current.kidLabels.get("kid")).toBe("Test child");
  const twin = { ...kid, id: "twin", date_of_birth: "2020-11-30" };
  rerender({ ...input, kids: kind === "trial" ? [twin] : input.kids, trialKids: kind === "trial" ? input.trialKids : [twin] });
  expect([result.current.kidLabels.get("kid"), result.current.kidLabels.get("twin")])
    .toEqual(["Test child · born 3 Feb 2019", "Test child · born 30 Nov 2020"]);
});
