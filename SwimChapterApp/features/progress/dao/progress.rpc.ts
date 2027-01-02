import { supabase } from "@/lib/supabase";

export const fetchDueCount = () => supabase.rpc("coach_progress_due_count");

export const fetchChildren = () => supabase.rpc("coach_progress_list");

export const fetchTimeline = (studentId: string) => supabase.rpc("student_timeline", { p_student_id: studentId });

export const writeUpdate = (saveKey: string, studentId: string, words: string) =>
  supabase.rpc("write_progress_update", { p_save_key: saveKey, p_student_id: studentId, p_words: words });

export const changeUpdate = (updateId: string, version: number, words: string) =>
  supabase.rpc("change_my_progress_update", { p_update_id: updateId, p_version: version, p_words: words });

export const deleteUpdate = (updateId: string, version: number) =>
  supabase.rpc("delete_my_progress_update", { p_update_id: updateId, p_version: version });
