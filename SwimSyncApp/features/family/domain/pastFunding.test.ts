import { renderHook, waitFor } from "@testing-library/react-native";
import { useLessonCost } from "./useLessonCost";
import { costText } from "./costText";
import { familyOf } from "./family";
import { sampleFamily, TODAY } from "../testing/sampleFamily";
import { fetchLessonFunding } from "../dao/family.rpc";
import { fetchMissDecision } from "../dao/family.repo";
import { needsRenewal } from "./packsFor";
jest.mock("../dao/family.rpc", () => ({ fetchLessonFunding: jest.fn() }));
jest.mock("../dao/family.repo", () => ({ fetchMissDecision: jest.fn() }));

const family = familyOf(sampleFamily(), TODAY, 600, "Family", "active");
const lesson = { ...family.past[0], childId: "ava", sessionId: "session" };
it.each(["cancelled_rain", "cancelled_coach", "trial_free", "holiday"])("recognises the saved nonbillable status %s", async status => {
  (fetchLessonFunding as jest.Mock).mockResolvedValue({ data: null, error: { code: "42501" } });
  const row = { ...lesson, status };
  const { result } = renderHook(() => useLessonCost(row, family));
  await waitFor(() => expect(result.current).toBe("No charge"));
});
it.each([["notice_in_time", "No charge"], ["charged_adhoc", "Recorded after billing. Ask the school about this charge."],
  ["unknown", "Could not be loaded"]])("checks the saved miss reason in a closed month %s", async (reason, expected) => {
  (fetchLessonFunding as jest.Mock).mockResolvedValue({ data: "closed" });
  (fetchMissDecision as jest.Mock).mockResolvedValue({ data: [{ reason }], error: null });
  const row = { ...lesson, status: "absent" };
  const { result } = renderHook(() => useLessonCost(row, family));
  await waitFor(() => expect(result.current).toBe(expected));
});
it("distinguishes loading from a failed estimate", () => {
  expect(costText({ from: "ask" }, { ...family, refreshing: true })).toMatch(/checking/i);
});
it("does not send a renewed family another reminder for the old package", () => {
  const old = { ...family.packs[0], left: 0 };
  const renewed = { ...old, id: "new", left: 5, startsOn: TODAY, endsOn: null };
  expect(needsRenewal({ ...family, packs: [old] }, old)).toBe(true);
  expect(needsRenewal({ ...family, packs: [old, renewed] }, old)).toBe(false);
  expect(needsRenewal({ ...family, packs: [old, { ...renewed, schoolId: "other" }] }, old)).toBe(true);
});
it("does not tell a parent an unlisted lesson was paid", async () => {
  (fetchLessonFunding as jest.Mock).mockResolvedValue({ data: "check_payment" });
  const row = { ...lesson, status: "present" };
  const { result } = renderHook(() => useLessonCost(row, family));
  await waitFor(() => expect(result.current).toBe("Ask the school whether your payment covered this lesson."));
});
