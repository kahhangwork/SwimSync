import { supabase } from "@/lib/supabase";

export const studentTimeline = (studentId: string) =>
  supabase.rpc("student_timeline", { p_student_id: studentId });

export const updateHistory = (updateId: string) =>
  supabase.rpc("progress_update_history", { p_update_id: updateId });

export const shareUpdate = (updateId: string, version: number, words: string) =>
  supabase.rpc("share_progress_update", { p_update_id: updateId, p_version: version, p_words: words });

export const editSharedUpdate = (updateId: string, version: number, words: string) =>
  supabase.rpc("edit_shared_progress_update", { p_update_id: updateId, p_version: version, p_words: words });

export const takeBackUpdate = (updateId: string, version: number) =>
  supabase.rpc("take_back_progress_update", { p_update_id: updateId, p_version: version });
