import { supabase } from "@/lib/supabase";
import { ROW_LIMIT, sgDayEnd, sgDayStart } from "../constants";

export function loadAuditLog(
  entityFilter: string,
  dateFrom: string,
  dateTo: string
) {
  let query = supabase
    .from("audit_log")
    .select(
      "id, created_at, actor_id, action, entity_type, entity_id, old_value, new_value, profiles(full_name)",
    )
    .order("created_at", { ascending: false })
    .limit(ROW_LIMIT);

  if (entityFilter !== "All") query = query.eq("entity_type", entityFilter);
  if (dateFrom) query = query.gte("created_at", sgDayStart(dateFrom));
  if (dateTo) query = query.lte("created_at", sgDayEnd(dateTo));

  return query;
}
