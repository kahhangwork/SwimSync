import { supabase } from "@/lib/supabase";

export function readDecisions(sessionId: string, counted = false) {
  return supabase
    .from("absence_decisions")
    .select("student_id, reason, deadline", counted ? { count: "exact" } : undefined)
    .eq("lesson_session_id", sessionId);
}

export async function readLinkedStudents(school: string, studentIds: string[]) {
  const linked = new Set<string>();
  for (let i = 0; i < studentIds.length; i += 100) {
    const batch = studentIds.slice(i, i + 100);
    const { data, count, error } = await supabase
      .from("parent_students")
      .select("student_id, parents!inner(parent_tenants!inner(tenant_id))", { count: "exact" })
      .eq("parents.parent_tenants.tenant_id", school)
      .in("student_id", batch);
    if (error || !data || count !== data.length) throw new Error("Incomplete family links");
    for (const row of data) {
      const memberships = row.parents?.parent_tenants;
      if (!batch.includes(row.student_id) || linked.has(row.student_id) ||
          memberships?.length !== 1 || memberships[0].tenant_id !== school) {
        throw new Error("Invalid family link");
      }
      linked.add(row.student_id);
    }
  }
  return linked;
}
