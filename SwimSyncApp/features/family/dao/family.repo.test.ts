import * as repo from "./family.repo";

let mockChain: unknown[][] = [];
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

const chain = (run: () => unknown) => {
  mockChain = [];
  run();
  return mockChain;
};
const columns = (run: () => unknown) => String(chain(run).find((c) => c[0] === "select")![1]).split(/[\s,()]+/);

describe("every read names whose rows it wants, so a parent who also runs the school sees only their own", () => {
  it.each<[string, () => unknown, unknown[][]]>([
    ["parent", () => repo.fetchParent({ id: "me" }), [["eq", "profile_id", "me"], ["single"]]],
    ["schools", () => repo.fetchSchools("p1"), [["eq", "parent_id", "p1"]]],
    ["invoices", () => repo.fetchInvoices("p1"), [["eq", "parent_id", "p1"]]],
    ["packages", () => repo.fetchPackages("p1"), [["eq", "parent_id", "p1"], ["or", "status.in.(pending,active),and(status.eq.cancelled,confirmed_at.not.is.null)"]]],
    ["what a school promises a friend", () => repo.fetchReferralTerms("t"), [["from", "tenants"], ["eq", "id", "t"], ["single"]]],
    ["credit notes, never a reversed one", () => repo.fetchCreditNotes("p1"), [["eq", "parent_id", "p1"], ["neq", "status", "reversed"]]],
    ["rewards still to use", () => repo.fetchRewards("p1"), [["eq", "parent_id", "p1"], ["eq", "status", "available"]]],
    ["claims", () => repo.fetchClaims("p1"), [["eq", "parent_id", "p1"], ["is", "dismissed_at", null]]],
    ["past lessons", () => repo.fetchPastLessons(["a"], "2026-12-23"), [["in", "attendance.student_id", ["a"]], ["lte", "session_date", "2026-12-23"]]],
    ["future holidays", () => repo.fetchFutureHolidays(["a"], "2026-12-23", "2027-01-20"), [
      ["from", "attendance"], ["select", "student_id, lesson_sessions!inner(class_id, session_date)", { count: "exact" }],
      ["in", "student_id", ["a"]], ["eq", "status", "holiday"], ["gt", "lesson_sessions.session_date", "2026-12-23"],
      ["lte", "lesson_sessions.session_date", "2027-01-20"],
    ]],
    ["skills", () => repo.fetchSkillProgress(["a"]), [["in", "student_id", ["a"]]]],
    ["notices still standing", () => repo.fetchNotices(["a"], "x"), [["in", "student_id", ["a"]], ["is", "withdrawn_at", null]]],
    ["trials still on", () => repo.fetchTrials(["a"], "x"), [["in", "student_id", ["a"]], ["is", "cancelled_at", null]]],
    ["make-ups still on", () => repo.fetchMakeups(["a"], "x"), [["in", "student_id", ["a"]], ["is", "cancelled_at", null]]],
    ["products on sale at these schools", () => repo.fetchProducts(["t"]), [["in", "tenant_id", ["t"]], ["eq", "is_active", true]]],
    ["a lesson's bill, for this child", () => repo.fetchLessonInvoice("s", "a"), [["eq", "lesson_session_id", "s"], ["eq", "student_id", "a"]]],
    ["a lesson's package, for this child, not given back", () => repo.fetchLessonPackage("s", "a"), [["eq", "lesson_session_id", "s"], ["eq", "student_id", "a"], ["is", "reversed_at", null]]],
    ["packages behind invoice lines, not given back", () => repo.fetchItemPackages(["i"]), [["in", "invoice_item_id", ["i"]], ["is", "reversed_at", null]]],
  ])("%s", (_name, run, filters) => {
    const calls = chain(run);
    for (const f of filters) expect(calls).toContainEqual(f);
  });
});

it("bookings and messages have a first day but no last day, so one far ahead is never lost", () => {
  for (const read of [repo.fetchTrials, repo.fetchMakeups, repo.fetchNotices]) {
    const calls = chain(() => read(["a"], "2026-12-23"));
    expect(calls).toContainEqual(["gte", "session_date", "2026-12-23"]);
    expect(calls.map((c) => c[0])).not.toContain("lte");
  }
});

it("a class's price and a past lesson's coach are never read from the class itself", () => {
  for (const run of [() => repo.fetchParent({ id: "me" }), () => repo.fetchTrials(["a"], "x"), () => repo.fetchMakeups(["a"], "x")]) {
    expect(columns(run)).toContain("day_of_week");
    expect(columns(run)).not.toContain("price_per_lesson");
  }
  expect(columns(() => repo.fetchPastLessons(["a"], "x"))).not.toContain("coaches");
});

describe("the amount to pay is what the family owes", () => {
  it("a package reads amount_payable, never its full value", () => {
    const cols = columns(() => repo.fetchPackageForPay("k1"));
    expect(cols).toContain("amount_payable");
    expect(cols).not.toContain("total_value");
    expect(chain(() => repo.fetchPackageForPay("k1"))).toContainEqual(["eq", "id", "k1"]);
  });

  it("an invoice reads net_amount", () => {
    const cols = columns(() => repo.fetchInvoiceForPay("i1"));
    expect(cols).toContain("net_amount");
    expect(cols).not.toContain("gross_amount");
  });
});

it("cancelling touches only a package still waiting for payment, and says whether it did", () => {
  const calls = (claimedAt: string | null) => chain(() => repo.cancelPackageRequest("k1", claimedAt));
  const base = [["from", "parent_packages"], ["update", { status: "cancelled" }], ["eq", "id", "k1"], ["eq", "status", "pending"]];
  expect(calls("2026-12-23T09:00:00.123456+08:00")).toEqual([...base, ["eq", "paid_claimed_at", "2026-12-23T09:00:00.123456+08:00"], ["select", "id"]]);
  expect(calls(null)).toEqual([...base, ["is", "paid_claimed_at", null], ["select", "id"]]);
});
