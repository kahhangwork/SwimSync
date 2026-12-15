
import { supabase } from "./supabase";
import { coveredOutFrom, MAX_PROBE } from "./coachRoster";

export async function fetchIsMainOnSession(
  sessionId: string
): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc("coach_is_main_on_session", {
      p_session_id: sessionId,
    });
    if (error) return true;
    return data === false ? false : true;
  } catch {
    return true;
  }
}

export async function fetchCoveredOutSessions(
  sessionIds: readonly string[]
): Promise<Set<string>> {
  const unique = [...new Set(sessionIds)];
  if (unique.length === 0) return new Set();
  if (unique.length > MAX_PROBE) return new Set();
  try {
    const { data, error } = await supabase.rpc("sessions_i_am_main_on", {
      p_session_ids: unique,
    });
    if (error || !Array.isArray(data)) return new Set();
    return coveredOutFrom(unique, data);
  } catch {
    return new Set();
  }
}
