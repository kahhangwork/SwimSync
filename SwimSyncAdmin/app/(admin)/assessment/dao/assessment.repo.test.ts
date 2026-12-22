import { beforeEach, expect, it, vi } from "vitest";
import { loadActiveClasses, loadEnrolments, loadGradeScale, loadLevels, loadProgress } from "./assessment.repo";
import * as detail from "../[classId]/dao/assessClass.repo";

type Request = {
  table: string; fields: string; exact: boolean; filters: Record<string, unknown>; order: string[]; from: number; to: number;
};
type Response = { data: unknown[] | null; count: number | null; error?: { message: string } };
let read: (q: Request) => Response;
let requests: Request[];

function from(table: string) {
  const q: Request = { table, fields: "", exact: false, filters: {}, order: [], from: 0, to: 999 };
  requests.push(q);
  const chain = {
    select(fields: string, opts?: { count: string }) { q.fields = fields; q.exact = opts?.count === "exact"; return chain; },
    eq(key: string, value: unknown) { q.filters[key] = value; return chain; },
    in(key: string, ids: string[]) { q.filters[key] = ids; return chain; },
    order(key: string) { q.order.push(key); return chain; },
    range(start: number, end: number) { q.from = start; q.to = end; return chain; },
    single() { return chain; },
    then(resolve: (v: Response) => void) { resolve(read(q)); },
  };
  return chain;
}

vi.mock("@/lib/supabase", () => ({ supabase: { from: (table: string) => from(table) } }));

const id = (n: number) => "169f0000-0000-0000-0000-" + String(n).padStart(12, "0");
const ids = Array.from({ length: 1001 }, (_, i) => id(i + 10));
const level = { id: id(1), label: "Level", sort_order: 1 };
const student = { id: id(2), full_name: "Test", level_id: null };
const cell = { student_id: student.id, skill_id: id(3), grade_level_id: id(4), graded_at: "2026-09-16T00:00:00+08:00" };
const empty = { data: [], count: 0 };
function source(tables: Record<string, unknown[]>) {
  return (q: Request) => {
    const rows = tables[q.table] ?? [];
    return { data: rows.slice(q.from, q.to + 1), count: rows.length };
  };
}

beforeEach(() => {
  requests = [];
  read = () => empty;
});

it("reads all 1001 active classes and grade ranks with stable ties and hidden names", async () => {
  read = source({
    classes: ids.map(key => ({ id: key, title: "Lane", start_time: "09:00:00", day_of_week: "monday",
      is_active: true, colour: null, coaches: null, locations: null, coach_id: id(1), location_id: id(2) })),
    skill_grade_levels: ids.map((key, rank) => ({ id: key, label: "Test", rank })),
  });
  const [classes, scale] = await Promise.all([loadActiveClasses(), loadGradeScale()]);
  expect(classes.data?.map(c => c.id)).toEqual(ids);
  expect(scale.data?.map(g => g.id)).toEqual(ids);
  const first = requests.find(q => q.table === "classes")!;
  expect(first.filters).toEqual({ is_active: true });
  expect(first.fields).toContain("coach_id");
  expect(first.fields).toContain("location_id");
  expect(first.order).toEqual(["day_of_week", "start_time", "id"]);
  expect(requests.find(q => q.table === "skill_grade_levels")?.order).toEqual(["rank", "id"]);
  expect(requests.every(q => q.exact && q.to === q.from + 999)).toBe(true);
});

it("reads each class's colour, or none, and refuses anything else", async () => {
  const lane = { id: id(1), title: "Lane", start_time: "09:00:00", day_of_week: "monday",
    is_active: true, coaches: null, locations: null, coach_id: id(1), location_id: id(2) };
  for (const colour of ["rose", null]) {
    read = source({ classes: [{ ...lane, colour }] });
    expect((await loadActiveClasses()).data?.[0].colour).toBe(colour);
  }
  expect(requests[0].fields).toMatch(/\bcolour\b/);
  for (const colour of [undefined, 7]) {
    read = source({ classes: [{ ...lane, colour }] });
    const result = await loadActiveClasses();
    expect(result.data).toBeNull();
    expect(result.error?.message).toBeTruthy();
  }
});

it("loads 1001 levels and hydrates 1001 skills on the final level in scoped batches", async () => {
  const levels = ids.map(key => ({ ...level, id: key }));
  const skills = ids.map(key => ({ ...level, id: key, level_id: ids[1000] }));
  read = q => {
    if (q.table === "tenant_levels") return source({ tenant_levels: levels })(q);
    if (!(q.filters.level_id as string[]).includes(ids[1000])) return empty;
    return source({ tenant_level_skills: skills })(q);
  };
  const result = await loadLevels();
  expect(result.data?.map(row => row.id)).toEqual(ids);
  expect(result.data?.[0].tenant_level_skills).toEqual([]);
  expect(result.data?.[1000].tenant_level_skills.map(skill => skill.id)).toEqual(ids);
  const batches = requests.filter(q => q.table === "tenant_level_skills");
  expect(batches.every(q => q.exact && (q.filters.level_id as string[]).length <= 100 && q.order.at(-1) === "id")).toBe(true);
  expect(requests.find(q => q.table === "tenant_levels")?.fields).not.toContain("tenant_level_skills");
});

it("retains all 1001 active enrolments and progress cells on the index and class", async () => {
  read = source({
    student_class_enrolments: ids.map(key => ({ id: key, class_id: id(1), students: { ...student, id: key } })),
    student_skill_progress: ids.map(key => ({ ...cell, skill_id: key })),
  });
  const index = await loadEnrolments([id(1)]);
  const roster = await detail.loadEnrolments(id(1));
  expect(index.data?.map(row => row.students?.id)).toEqual(ids);
  expect(roster.data?.map(row => row.students?.id)).toEqual(ids);
  expect(roster.data?.[0]).toEqual({ students: { ...student, id: ids[0] } });
  expect((await loadProgress([student.id])).data?.map(row => row.skill_id)).toEqual(ids);
  expect((await detail.loadProgress([student.id])).data?.map(row => row.skill_id)).toEqual(ids);
  for (const q of requests) {
    expect(q.exact).toBe(true);
    if (q.table === "student_class_enrolments") expect(q.filters).toEqual({ class_id: [id(1)], is_active: true });
    else expect(q.filters).toEqual({ student_id: [student.id] });
  }
});

it("deduplicates and bounds class and student IDs without querying empty lists", async () => {
  await loadEnrolments([]);
  await loadProgress([]);
  expect(requests).toEqual([]);
  await loadEnrolments([...ids, ids[0]]);
  await loadProgress([...ids, ids[0]]);
  for (const key of ["class_id", "student_id"]) {
    const batches = requests.filter(q => q.filters[key]);
    expect(batches.flatMap(q => q.filters[key])).toEqual(ids);
    expect(batches.every(q => (q.filters[key] as string[]).length <= 100)).toBe(true);
  }
});

it("retains explicit null student embeds", async () => {
  read = source({ student_class_enrolments: [{ id: id(5), class_id: id(1), students: null }] });
  expect((await detail.loadEnrolments(id(1))).data).toEqual([{ students: null }]);
});

it.each([loadActiveClasses, loadLevels, detail.loadLevels, loadGradeScale, detail.loadGradeScale,
  () => loadEnrolments([id(1)]), () => detail.loadEnrolments(id(1)), () => loadProgress([student.id]),
])("fails closed on a short page or empty error message for %s", async load => {
  for (const response of [{ data: [], count: 1 }, { data: null, count: null, error: { message: "" } }]) {
    read = () => response;
    const result = await load();
    expect(result.error?.message).toBeTruthy();
    expect(result.data).toBeNull();
  }
});

it("does not present a failed skills page as an empty level", async () => {
  read = q => q.table === "tenant_levels" ? { data: [level], count: 1 }
    : { data: null, count: null, error: { message: "Denied" } };
  expect(await detail.loadLevels()).toEqual({ data: null, error: { message: "Denied" } });
});

it("rejects mismatched scope, duplicate student skills and invalid timestamps", async () => {
  for (const rows of [[cell, cell], [{ ...cell, student_id: id(9) }], [{ ...cell, graded_at: "2026-02-29T12:00:00Z" }]]) {
    read = source({ student_skill_progress: rows });
    expect((await loadProgress([student.id])).error?.message).toBeTruthy();
  }
  read = source({ student_class_enrolments: [{ id: id(8), class_id: id(9), students: student }] });
  expect((await loadEnrolments([id(1)])).error?.message).toBeTruthy();
});

it("rejects a missing class response with a blank error", async () => {
  read = () => ({ data: null, count: null, error: { message: "" } });
  expect((await detail.loadClass(id(1))).error?.message).toBeTruthy();
});

it("uses the same complete progress in the single-child grading modal", async () => {
  const { fetchSkillProgress } = await import("../../students/dao/students.repo");
  read = source({ student_skill_progress: ids.map(skill_id => ({ ...cell, skill_id })) });
  expect((await fetchSkillProgress(student.id)).data?.map(row => row.skill_id)).toEqual(ids);
});
