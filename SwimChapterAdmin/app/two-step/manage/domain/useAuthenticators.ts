import { useEffect, useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { fewestToKeep, twoStepHref, type Authenticator } from "@/lib/twoStep";
import { listAuthenticators, needsBackup, readTwoStep, removeAuthenticator } from "@/lib/twoStep.auth";
import { hasSession } from "../../dao/twoStep.repo";

export function useAuthenticators(go: (href: string) => void) {
  const [list, setList] = useState<Authenticator[] | null>(null);
  const [keep, setKeep] = useState(1);
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

  const load = useGuardedLoad(async (isStale) => {
    setProblem(null);
    const signedIn = await hasSession();
    if (isStale()) return;
    if (!signedIn) {
      go("/login");
      return;
    }
    const answer = await readTwoStep();
    if (isStale()) return;
    if (answer.error !== null) {
      setList(null);
      setProblem(answer.error);
      return;
    }
    if (answer.value !== "ok") {
      go(twoStepHref("/two-step/manage"));
      return;
    }
    const [mine, backup] = await Promise.all([listAuthenticators(), needsBackup()]);
    if (isStale()) return;
    if (mine.error !== null || backup.error !== null) {
      setList(null);
      setProblem(mine.error ?? backup.error);
      return;
    }
    setList(mine.value);
    setKeep(fewestToKeep(backup.value));
  });

  useEffect(() => void load(), [load]);

  async function remove(id: string) {
    setRemoving(true);
    const now = await listAuthenticators();
    const spare = now.error === null && now.value.length > keep;
    const refused = spare ? await removeAuthenticator(id) : now.error;
    await load();
    setRemoving(false);
    if (refused !== null) setProblem(refused);
  }

  return { list, keep, problem, removing, load, remove };
}
