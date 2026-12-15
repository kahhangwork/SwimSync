import { supabase } from "@/lib/supabase";
import type { DataOf } from "@/lib/database.overrides";
import { fetchMarkableFloor } from "@/lib/markableFloor";
import { fetchIsMainOnSession } from "@/lib/sessionMainCoach";
import { notifyCreditNoteEmails } from "@/lib/creditNoteEmail";

export const isActiveClassShadow = (id: string) =>
  supabase.rpc("coach_is_active_class_shadow", { p_class_id: id });

export const sessionShadowCoaches = (id: string, date: string) =>
  supabase.rpc(
        "session_shadow_coaches",
        { p_class_id: id, p_session_date: date }
      );

export const fetchFloor = () => fetchMarkableFloor();

export const isMainOnSession = (sid: string) => fetchIsMainOnSession(sid);

export const notifyCreditNotes = (sid: string) => notifyCreditNoteEmails(supabase, sid);

export type ShadowCoachRow = DataOf<typeof sessionShadowCoaches>[number];
