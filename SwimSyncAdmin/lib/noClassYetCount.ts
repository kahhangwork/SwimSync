import { supabase } from "@/lib/supabase";

const QUERY = {
  search: "", searchField: "all", filters: {}, sort: { key: "full_name", dir: "asc" }, offset: 0, limit: 1,
};

export async function fetchNoClassYetCount(): Promise<number | null> {
  try {
    const { data, error } = await supabase.rpc("unassigned_table", { p_query: QUERY, p_column: "full_name" });
    if (error) return null;
    const total = (data as { scopeTotal?: unknown } | null)?.scopeTotal;
    return Number.isSafeInteger(total) ? (total as number) : null;
  } catch {
    return null;
  }
}
