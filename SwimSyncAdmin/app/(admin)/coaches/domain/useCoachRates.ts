import { useEffect, useState } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { can } from "@/lib/permissions";
import type { ServerPage } from "@/lib/tableQuery";
import * as repo from "../dao/coaches.repo";
import type { CoachRates, CoachRow } from "../types";
import { ratesByCoach } from "./coachRates";
import { useRateEditor } from "./useRateEditor";

type Page = ServerPage<CoachRow>;

export function useCoachRates(page: Page | undefined) {
  const { status, perms } = usePermissions();
  const canView = status === "ready" && can(perms, "wages", "view");
  const canEdit = status === "ready" && can(perms, "wages", "edit");
  const [loaded, setLoaded] = useState<{ page: Page; rates: Map<string, CoachRates> | null }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const reload = useGuardedLoad(async isStale => {
    setLoaded(undefined);
    if (!canView || !page) return;
    const ids = page.rows.map(row => row.id);
    let rates: Map<string, CoachRates> | null = null;
    try {
      const { data, error } = await repo.loadCoachRates(ids);
      if (data && !error) rates = ratesByCoach(ids, data);
    } catch {
      rates = null;
    }
    if (!isStale()) setLoaded({ page, rates });
  });

  useEffect(() => {
    void reload();
  }, [canView, page, reload]);

  const editor = useRateEditor(async () => {
    setMessage("Rate saved.");
    await reload();
  }, setBusy, setMessage);

  const current = canView && loaded?.page === page ? loaded : undefined;

  return {
    canView,
    canEdit,
    failed: current?.rates === null,
    ratesOf: (coachId: string) => current?.rates?.get(coachId),
    reload,
    busy,
    message,
    ...editor,
    openRate: (coach: CoachRow, rates: CoachRates) => {
      setMessage(null);
      editor.openRate({ id: coach.id, name: coach.full_name, ...rates });
    },
    closeRate: () => {
      editor.closeRate();
      if (!message) return;
      setMessage(null);
      void reload();
    },
  };
}
