"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { NavContext, type NavCounts } from "@/components/NavContext";
import { usePermissions } from "@/components/PermissionsProvider";
import { sectionsFor } from "@/lib/adminNav";
import { supabase } from "@/lib/supabase";
import { onCountChange } from "@/lib/countChanges";
import { fetchNoClassYetCount } from "@/lib/noClassYetCount";
import { fetchUnmarkedLessonCount } from "@/lib/unmarkedLessonCount";

const SETTLE_MS = 300;

export function NavCountsProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { status, tenantId, perms } = usePermissions();
  const sections = useMemo(
    () => (status === "ready" ? sectionsFor(tenantId, perms) : []),
    [status, tenantId, perms]
  );
  const [counts, setCounts] = useState<NavCounts>({});
  const [changes, setChanges] = useState(0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const stop = onCountChange(() => {
      clearTimeout(timer);
      timer = setTimeout(() => setChanges((n) => n + 1), SETTLE_MS);
    });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!tenantId) return;
    let stale = false;
    const shown = new Set(sections.flatMap((s) => s.tabs.map((t) => t.href)));
    const load = async (href: string, count: () => PromiseLike<number | null>) => {
      if (!shown.has(href)) return;
      const n = await count();
      if (!stale && n !== null) setCounts((prev) => ({ ...prev, [href]: n }));
    };

    void load("/invoices", () =>
      supabase
        .rpc("unbilled_sealed_lessons", { p_tenant: tenantId })
        .then(({ data, error }) => (error ? null : (data ?? []).length))
    );
    void load("/lessons", () => fetchUnmarkedLessonCount(tenantId));
    void load("/claims", () =>
      supabase
        .from("student_claims")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending")
        .then(({ count, error }) => (error ? null : count ?? 0))
    );
    void load("/unassigned", fetchNoClassYetCount);
    void load("/progress", () => supabase.rpc("progress_review_count").then(({ data, error }) => (error ? null : data ?? 0)));
    return () => {
      stale = true;
    };
  }, [pathname, tenantId, sections, changes]);

  return <NavContext.Provider value={{ pathname, sections, counts }}>{children}</NavContext.Provider>;
}
