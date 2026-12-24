import { supabase } from "@/lib/supabase";

export const fetchDueCount = () => supabase.rpc("coach_progress_due_count");

export const fetchTimeline = (studentId: string) => supabase.rpc("student_timeline", { p_student_id: studentId });
