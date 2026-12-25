import { supabase } from "@/lib/supabase";
import type { DataOf } from "@/lib/database.overrides";

export const fetchPresenceQuestions = () => supabase.rpc("my_presence_questions");

export const answerPresence = (sessionId: string, wasThere: boolean) =>
  supabase.rpc("answer_lesson_presence", { p_session: sessionId, p_was_there: wasThere });

export type PresenceQuestion = DataOf<typeof fetchPresenceQuestions>[number];
