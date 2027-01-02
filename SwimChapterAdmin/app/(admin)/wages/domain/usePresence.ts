import { useEffect, useRef, useState } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { can } from "@/lib/permissions";
import { answerPresence, presenceQuestions, type PresenceQuestion } from "../dao/wages.rpc";

const UNREACHABLE = "Could not reach the server. Reload to see whether this was saved.";

export function usePresence(tenantId: string | null, month: string) {
  const { perms } = usePermissions();
  const [questions, setQuestions] = useState<PresenceQuestion[]>([]);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const busy = useRef(false);

  const load = useGuardedLoad(async (isStale) => {
    if (!tenantId || !month) return setQuestions([]);
    let rows: PresenceQuestion[] | null = null;
    try {
      const { data, error } = await presenceQuestions(tenantId, month);
      rows = error ? null : data;
    } catch {
      rows = null;
    }
    if (isStale()) return;
    setFailed(rows === null);
    setQuestions(rows ?? []);
  });

  useEffect(() => {
    setChanged(false);
    setProblem(null);
    setQuestions([]);
    void load();
  }, [tenantId, month, load]);

  async function answer(question: PresenceQuestion, wasThere: boolean) {
    if (busy.current || question.was_there === wasThere) return;
    busy.current = true;
    setSaving(true);
    setProblem(null);
    try {
      const { error } = await answerPresence(question.session_id, wasThere);
      if (error) setProblem(error.code ? `Not saved: ${error.message}.` : UNREACHABLE);
      else setChanged(true);
    } catch {
      setProblem(UNREACHABLE);
    } finally {
      await load();
      busy.current = false;
      setSaving(false);
    }
  }

  return { canEdit: can(perms, "wages", "edit"), questions, failed, saving, problem, changed, answer, retry: () => load() };
}

export type PresenceState = ReturnType<typeof usePresence>;
