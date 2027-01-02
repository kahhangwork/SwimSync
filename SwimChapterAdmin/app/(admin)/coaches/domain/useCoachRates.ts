import { useEffect, useState } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { todayInSg } from "@/lib/lessonDates";
import { can } from "@/lib/permissions";
import type { ServerPage } from "@/lib/tableQuery";
import * as repo from "../dao/coaches.repo";
import type { CoachRow } from "../types";
import { ratesByCoach, toCoachRates } from "./coachRates";
import { useRateEditor } from "./useRateEditor";

type Page = ServerPage<CoachRow>;

export function useCoachRates(page: Page | undefined) {
  const { status, perms, tenantId } = usePermissions();
  const canView = status === "ready" && can(perms, "wages", "view");
  const canEdit = status === "ready" && can(perms, "wages", "edit");
  const [loaded, setLoaded] = useState<{ page: Page; rates: Map<string, repo.CoachRateRow[]> | null }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const reload = useGuardedLoad(async isStale => {
    setLoaded(undefined);
    if (!canView || !page) return;
    const ids = page.rows.map(row => row.id);
    let rates: Map<string, repo.CoachRateRow[]> | null = null;
    try {
      const { data, error } = await repo.loadCoachRates(ids);
      const believable = data && !error &&
        (data.length > 0 || !ids.length || (!!tenantId && await repo.canStillViewPay(tenantId)));
      if (believable) rates = ratesByCoach(ids, data);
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
  const ratesOf = (coachId: string) => {
    const rows = current?.rates?.get(coachId);
    return rows && toCoachRates(rows, todayInSg());
  };

  return {
    canView,
    canEdit,
    failed: current?.rates === null,
    ratesOf,
    reload,
    busy,
    message,
    ...editor,
    openRate: (coach: CoachRow) => {
      const rates = ratesOf(coach.id);
      if (!rates) return;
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
