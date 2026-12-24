import { supabase } from "@/lib/supabase";
import type { ScheduleUnit } from "../types";

export const loadProgressSettings = () => supabase.rpc("progress_settings");

export const setProgressSchedule = (every: number | null, unit: ScheduleUnit | null) =>
  supabase.rpc("set_progress_schedule", { p_every: every, p_unit: unit });
