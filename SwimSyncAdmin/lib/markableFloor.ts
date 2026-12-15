
import { supabase } from "./supabase";

export async function fetchMarkableFloor(): Promise<string | null> {
  try {
    const { data, error } = await supabase.rpc("markable_window_start");
    if (error) return null;

    return typeof data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data)
      ? data
      : null;
  } catch {
    return null;
  }
}
