import { supabase } from "@/lib/supabase";

export async function fetchUnmarkedLessonCount(tenantId: string | null): Promise<number | null> {
  if (!tenantId) return null;
  try {
    const { data, error } = await supabase.rpc("tenant_unmarked_lesson_count", { p_tenant: tenantId });
    if (error) return null;
    const n = Number(data ?? 0);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}
