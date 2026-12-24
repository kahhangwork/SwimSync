import { supabase } from "@/lib/supabase";

export const reviewQueue = () => supabase.rpc("progress_review_queue");

export const overdueUpdates = () => supabase.rpc("progress_overdue");

export const progressSettings = () => supabase.rpc("progress_settings");

export const shareUpdate = (updateId: string, version: number, words: string) =>
  supabase.rpc("share_progress_update", { p_update_id: updateId, p_version: version, p_words: words });

export const dontShareUpdate = (updateId: string, version: number) =>
  supabase.rpc("dont_share_progress_update", { p_update_id: updateId, p_version: version });
