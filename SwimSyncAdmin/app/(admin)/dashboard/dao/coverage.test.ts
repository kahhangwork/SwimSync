import { beforeEach, expect, it, vi } from "vitest";
import { confirmIndividualPayment, coverageEnabled, holidayReviewYear, loadCoverageFamilies } from "./coverage";

const db = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: db }));

const uuid = (n: number) => "10000000-0000-0000-0000-" + String(n).padStart(12, "0");
const school = uuid(1);
const first = { parent_id: uuid(2), family: "Family", student_id: uuid(3), child: "Ava", class_id: uuid(4),
  title: "Dolphins", category_id: uuid(5), next_day: "2027-01-02", held: uuid(6), expired: false };
const second = { ...first, student_id: uuid(7), child: "Ben", expired: true };
const contacts = [{ parent_id: uuid(2), parents: { profiles: { phone: null, email: "family@example.test" } } }];

function query(rows: unknown[], count = rows.length) {
  return { order: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(), range: vi.fn(async (a: number, b: number) => ({ data: rows.slice(a, b + 1), count, error: null })) };
}
beforeEach(() => {
  vi.resetAllMocks();
  db.from.mockImplementation(table => table === "parent_tenants" ? query(contacts) : query([{ id: uuid(5), name: "Group" }]));
});

it("checks the exact school, pages all gaps and groups siblings once without losing children", async () => {
  const rows = [first, second, ...Array.from({ length: 999 }, (_, i) => ({ ...first, student_id: uuid(i + 10) }))];
  const gaps = query(rows);
  db.rpc.mockReturnValue(gaps);
  const families = await loadCoverageFamilies(school);
  expect(db.rpc).toHaveBeenCalledWith("school_coverage_gaps", { p_school: school }, { count: "exact" });
  expect(gaps.range.mock.calls).toEqual([[0, 999], [1000, 1999], [0, 999], [1000, 1999]]);
  expect(families).toHaveLength(1);
  expect(families[0].gaps).toHaveLength(1001);
  expect(families[0].gaps.slice(0, 2).map(g => g.child)).toEqual(["Ava", "Ben"]);
  expect(families[0].gaps[0]).toMatchObject({ category: "Group", category_id: uuid(5) });
  expect(families[0].email).toBe("family@example.test");
  for (const call of db.from.mock.results) expect(call.value.eq).toHaveBeenCalledWith("tenant_id", school);
});

it.each([
  { rows: [first], count: 2 }, { rows: [first, { ...first, class_id: uuid(10) }] },
  { rows: [{ ...first, next_day: "2026-02-29" }] }, { rows: [{ ...first, parent_id: "bad" }] },
  { rows: [{ ...first, held: null }] }, { rows: [{ ...first, child: "" }] },
])("refuses incomplete or duplicate child and type results %j", async ({ rows, count }) => {
  db.rpc.mockReturnValue(query(rows, count));
  await expect(loadCoverageFamilies(school)).rejects.toThrow();
  expect(db.from).not.toHaveBeenCalled();
});

it("retains uncategorised lessons and safely handles hidden contact details", async () => {
  db.rpc.mockReturnValue(query([{ ...first, category_id: null }]));
  db.from.mockImplementation(table => table === "parent_tenants"
    ? query([{ parent_id: first.parent_id, parents: null }]) : query([]));
  const [family] = await loadCoverageFamilies(school);
  expect(family).toMatchObject({ email: null, phone: null, gaps: [{ category: "No class type" }] });
});

it("does not attach another family's contact details", async () => {
  db.rpc.mockReturnValue(query([first]));
  db.from.mockImplementation(table => table === "parent_tenants"
    ? query([{ ...contacts[0], parent_id: uuid(101) }]) : query([{ id: uuid(5), name: "Group" }]));
  await expect(loadCoverageFamilies(school)).rejects.toThrow();
});

it("records exactly the selected child, class and package after confirmation", async () => {
  db.rpc.mockReturnValue(query([first, second]));
  const family = (await loadCoverageFamilies(school))[0];
  db.rpc.mockResolvedValueOnce({ error: null });
  await confirmIndividualPayment(school, family.gaps[1]);
  expect(db.rpc).toHaveBeenLastCalledWith("confirm_individual_payment", {
    p_school: school, p_student: second.student_id, p_class: second.class_id, p_package: second.held,
  });
  db.rpc.mockResolvedValueOnce({ error: { code: "PV002" } });
  await expect(confirmIndividualPayment(school, family.gaps[1])).rejects.toThrow();
});

it("keeps a confirmed holiday year distinct from an unreadable year or switch", async () => {
  db.rpc.mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: null })
    .mockResolvedValueOnce({ data: null, error: { message: "offline" } }).mockResolvedValueOnce({ data: null });
  expect(await coverageEnabled()).toBe(true);
  expect(await holidayReviewYear(school)).toBeNull();
  expect(db.rpc).toHaveBeenLastCalledWith("holiday_review_year", { p_school: school });
  await expect(holidayReviewYear(school)).rejects.toThrow();
  await expect(coverageEnabled()).rejects.toThrow();
});
