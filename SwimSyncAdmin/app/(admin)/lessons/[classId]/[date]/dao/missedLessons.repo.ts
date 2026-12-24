import { supabase } from "@/lib/supabase";

export function readDecisions(sessionId: string) {
  return supabase
    .from("absence_decisions")
    .select("student_id, reason, deadline")
    .eq("lesson_session_id", sessionId);
}
