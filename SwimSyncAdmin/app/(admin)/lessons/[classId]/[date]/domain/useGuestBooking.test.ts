import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, type Mock, vi } from "vitest";
import type { ClassInfo, EligibleKid } from "../types";
import { useGuestBooking } from "./useGuestBooking";

let trial: Mock;
let makeup: Mock;
vi.mock("../dao/lessonDetail.rpc", () => ({
  bookTrial: (...args: unknown[]) => trial(...args),
  bookMakeup: (...args: unknown[]) => makeup(...args),
}));

beforeEach(() => {
  trial = vi.fn().mockResolvedValue({ error: null });
  makeup = vi.fn().mockResolvedValue({ error: null });
});

const cls: ClassInfo = {
  id: "target", title: "Pool", day_of_week: "monday", start_time: "09:00", end_time: "10:00",
  location_name: "Test", coach_id: "coach", category_id: "group", colour: null,
  capacity: 10, is_active: true, deactivated_at: null,
};
const home = { id: "home", title: "Lane", category_id: "group" };
const kid: EligibleKid = { id: "kid", full_name: "Test child", home_classes: [home], home_class_titles: ["Lane"] };

function selected(kind: "trial" | "makeup", initial = kid) {
  const input = {
    classId: cls.id, cls, date: "2026-09-14",
    kids: kind === "trial" ? [] : [initial],
    trialKids: kind === "trial" ? [{ id: kid.id, full_name: kid.full_name }] : [],
    reload: vi.fn(), setSaveMsg: vi.fn(),
  };
  const hook = renderHook(useGuestBooking, { initialProps: input });
  act(() => {
    hook.result.current.setBookKind(kind);
    hook.result.current.setBookKid(kid.id);
  });
  return { ...hook, input };
}

it.each(["trial", "makeup"] as const)("rejects a stale %s selection after reload", kind => {
  const { result, rerender, input } = selected(kind);
  rerender({ ...input, kids: [], trialKids: [] });
  act(() => result.current.requestBook());
  expect(trial).not.toHaveBeenCalled();
  expect(makeup).not.toHaveBeenCalled();
  expect(result.current.bookError).toBe("Choose a child.");
});

it.each([{ ...home, id: cls.id }, { ...home, category_id: "other" }])(
  "rejects an existing child whose only home class is now ineligible %j", next => {
    const { result, rerender, input } = selected("makeup");
    rerender({ ...input, kids: [{ ...kid, home_classes: [next] }] });
    act(() => result.current.requestBook());
    expect(makeup).not.toHaveBeenCalled();
    expect(result.current.bookError).toBe("Choose a child.");
  }
);

it("rejects a previously selected home that no longer matches the category", () => {
  const second = { ...home, id: "second" };
  const { result, rerender, input } = selected("makeup", { ...kid, home_classes: [home, second] });
  act(() => result.current.setBookHome(home.id));
  rerender({ ...input, kids: [{ ...kid, home_classes: [{ ...home, category_id: "other" }, second] }] });
  act(() => result.current.requestBook());
  expect(makeup).not.toHaveBeenCalled();
  expect(result.current.bookError).toBe("Choose which class this make-up replaces.");
});

it("preserves child and class search for an eligible make-up", async () => {
  const { result, input } = selected("makeup");
  act(() => result.current.setBookQuery("CHILD lane"));
  expect(result.current.makeupCandidates).toEqual([kid]);
  await act(async () => { result.current.requestBook(); });
  expect(makeup).toHaveBeenCalledWith(cls.id, input.date, kid.id, home.id);
  expect(input.reload).toHaveBeenCalledOnce();
});

it("still books a current trial selection", async () => {
  const { result, input } = selected("trial");
  await act(async () => { result.current.requestBook(); });
  expect(trial).toHaveBeenCalledWith(cls.id, input.date, kid.id);
  expect(input.reload).toHaveBeenCalledOnce();
});

it("does not silently substitute a different home when a selected home disappeared", () => {
  const next = { ...home, id: "next" };
  const { result, rerender, input } = selected("makeup", { ...kid, home_classes: [home, next] });
  act(() => result.current.setBookHome(home.id));
  rerender({ ...input, kids: [{ ...kid, home_classes: [next] }] });
  act(() => result.current.requestBook());
  expect(makeup).not.toHaveBeenCalled();
  expect(result.current.bookKid).toBe("");
  expect(result.current.bookHome).toBe("");
});
