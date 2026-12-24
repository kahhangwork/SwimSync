import { useCallback, useEffect, useRef, useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { answerPresence, fetchPresenceQuestions, type PresenceQuestion } from "../dao/presence.rpc";

const TRY_AGAIN = "Not saved. Check your connection and try again.";

export function usePresenceQuestions(refresh: number) {
  const showToast = useAppStore((s) => s.showToast);
  const [questions, setQuestions] = useState<PresenceQuestion[]>([]);
  const [saving, setSaving] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const turn = useRef(0);
  const pressed = useRef(false);

  const load = useCallback(() => {
    const mine = ++turn.current;
    const show = (rows: PresenceQuestion[] | null) => {
      if (mine !== turn.current) return;
      setFailed(rows === null);
      if (rows) setQuestions(rows);
    };
    fetchPresenceQuestions().then(({ data, error }) => show(error ? null : data), () => show(null));
  }, []);

  useEffect(() => {
    load();
  }, [load, refresh]);

  async function answer(question: PresenceQuestion, wasThere: boolean) {
    if (pressed.current) return;
    pressed.current = true;
    setSaving(question.session_id);
    try {
      const { error } = await answerPresence(question.session_id, wasThere);
      if (error) showToast(error.code ? `Not saved: ${error.message}.` : TRY_AGAIN, "error");
      else {
        showToast(wasThere ? "Saved. You are paid for this lesson." : "Saved. You are not paid for this lesson.", "success");
        setQuestions((prev) => prev.filter((q) => q.session_id !== question.session_id));
      }
      load();
    } catch {
      showToast(TRY_AGAIN, "error");
    } finally {
      pressed.current = false;
      setSaving(null);
    }
  }

  return { questions, failed, saving, answer, retry: load };
}
