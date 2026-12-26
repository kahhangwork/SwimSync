import { contactNumber } from "@/lib/contactPhone";
import type { RlsNullable, Rpc } from "@/lib/database.overrides";
import { monthBounds } from "@/lib/lessonDates";
import { readTableRows } from "@/lib/readTableRows";
import { supabase } from "@/lib/supabase";
import type { CoverageFamily, Gap } from "../types";

type GapRow = RlsNullable<Rpc<"school_coverage_gaps">["Returns"][number], "category_id">;

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error("Incomplete reminder data.");
}

const uuid = (v: unknown) => typeof v === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v);
const text = (v: unknown) => typeof v === "string" && v.trim() !== "";

export async function coverageEnabled() {
  const { data, error } = await supabase.rpc("lesson_billing_enabled", {});
  check(!error && typeof data === "boolean");
  return data;
}

export async function holidayReviewYear(school: string) {
  const { data, error } = await supabase.rpc("holiday_review_year", { p_school: school });
  check(!error && (data === null || (Number.isInteger(data) && data >= 1000 && data <= 9999)));
  return data;
}

async function categories(school: string) {
  const rows = await readTableRows((from, to) => supabase.from("class_categories")
    .select("id,name", { count: "exact" }).eq("tenant_id", school).order("id").range(from, to), row => {
    check(row && uuid(row.id) && text(row.name));
    return row.id;
  });
  return new Map(rows.map(row => [row.id, row.name]));
}

async function contacts(school: string, ids: string[]) {
  const byParent = new Map<string, { phone: string | null; email: string | null }>();
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const rows = await readTableRows((from, to) => supabase.from("parent_tenants")
      .select("parent_id,parents(profiles(email,phone))", { count: "exact" })
      .eq("tenant_id", school).eq("is_active", true).in("parent_id", batch)
      .order("parent_id").range(from, to), row => {
      check(row && batch.includes(row.parent_id));
      return row.parent_id;
    });
    check(rows.length === batch.length);
    for (const row of rows) {
      const p = row.parents?.profiles;
      check(row.parents === null || p === null || (p && typeof p.email === "string" && (p.phone === null || typeof p.phone === "string")));
      byParent.set(row.parent_id, {
        phone: contactNumber(p?.phone),
        email: p?.email && /^[^\s@?#%]+@[^\s@?#%]+$/.test(p.email) ? p.email : null,
      });
    }
  }
  return byParent;
}

export async function loadCoverageFamilies(school: string) {
  const rows = await readTableRows<GapRow>((from, to) => supabase.rpc("school_coverage_gaps",
    { p_school: school }, { count: "exact" }).order("next_day").order("parent_id").order("student_id").order("class_id")
    .range(from, to), row => {
    check(row && uuid(row.student_id) && uuid(row.parent_id) && uuid(row.class_id) && uuid(row.held) &&
      (row.category_id === null || uuid(row.category_id)) && text(row.title) && text(row.child) && text(row.family) &&
      typeof row.expired === "boolean" && typeof row.next_day === "string" &&
      /^[1-9]\d{3}-(0[1-9]|1[012])-\d{2}$/.test(row.next_day));
    const { start, end } = monthBounds(row.next_day.slice(0, 7));
    check(row.next_day >= start && row.next_day <= end);
    return row.student_id + "/" + row.category_id;
  });
  if (!rows.length) return [];
  const [parents, types] = await Promise.all([
    contacts(school, [...new Set(rows.map(row => row.parent_id))]), categories(school),
  ]);
  const families = new Map<string, CoverageFamily>();
  for (const row of rows) {
    const contact = parents.get(row.parent_id);
    const category = row.category_id === null ? "No class type" : types.get(row.category_id);
    check(contact && category);
    let family = families.get(row.parent_id);
    if (!family) {
      family = { id: row.parent_id, name: row.family, ...contact, gaps: [] };
      families.set(row.parent_id, family);
    }
    check(family.name === row.family);
    const { student_id, child, class_id, title, held, next_day, category_id } = row;
    family.gaps.push({ student_id, child, class_id, title, held, next_day, category_id, category });
  }
  return [...families.values()];
}

export async function confirmIndividualPayment(school: string, gap: Gap) {
  const { error } = await supabase.rpc("confirm_individual_payment", {
    p_school: school, p_student: gap.student_id, p_class: gap.class_id, p_package: gap.held,
  });
  if (error) throw new Error("Could not confirm individual payment.");
}
