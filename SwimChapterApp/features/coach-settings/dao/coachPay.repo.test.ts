import { fetchMyPayouts, fetchPayoutItems } from "./coachPay.repo";
import { ITEM_LIMIT } from "../constants";

const mockChain: unknown[][] = [];
jest.mock("@/lib/supabase", () => {
  const proxy: any = new Proxy(
    {},
    {
      get: (_t, name) => {
        if (name === "then") return undefined;
        return (...args: unknown[]) => {
          mockChain.push([name, ...args]);
          return proxy;
        };
      },
    }
  );
  return { supabase: proxy };
});

beforeEach(() => {
  mockChain.length = 0;
});

describe("coachPay.repo money chains", () => {
  it("payouts: the coach's last 12 months, newest first for this coach only, even when they may see every coach's pay", () => {
    fetchMyPayouts("profile-1");
    expect(mockChain).toEqual([
      ["from", "coach_payouts"],
      ["select", "id, period_month, gross_amount, status, coaches!inner(profile_id)"],
      ["eq", "coaches.profile_id", "profile-1"],
      ["order", "period_month", { ascending: false }],
      ["limit", 12],
    ]);
  });

  it("payout items: the lines of THESE payouts, adjustments marked, capped", () => {
    fetchPayoutItems(["p1", "p2"]);
    expect(mockChain).toEqual([
      ["from", "coach_payout_items"],
      ["select", "payout_id, class_title, session_date, amount, is_adjustment, original_period"],
      ["in", "payout_id", ["p1", "p2"]],
      ["limit", ITEM_LIMIT],
    ]);
  });
});
