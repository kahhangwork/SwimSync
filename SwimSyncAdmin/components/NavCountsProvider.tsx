"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { NavContext, type NavCounts } from "@/components/NavContext";
import { usePermissions } from "@/components/PermissionsProvider";
import { sectionsFor } from "@/lib/adminNav";
import { supabase } from "@/lib/supabase";
import { fetchUnmarkedLessonCount } from "@/lib/unmarkedLessonCount";

export function NavCountsProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { status, tenantId, perms } = usePermissions();
  const sections = useMemo(
    () => (status === "ready" ? sectionsFor(tenantId, perms) : []),
    [status, tenantId, perms]
  );
  const [counts, setCounts] = useState<NavCounts>({});

  useEffect(() => {
    if (!tenantId) return;
    let stale = false;
    const shown = new Set(sections.flatMap((s) => s.tabs.map((t) => t.href)));
    const load = async (href: string, count: () => PromiseLike<number>) => {
      if (!shown.has(href)) return;
      const n = await count();
      if (!stale) setCounts((prev) => ({ ...prev, [href]: n }));
    };

    void load("/invoices", () =>
      supabase
        .rpc("unbilled_sealed_lessons", { p_tenant: tenantId })
        .then(({ data }) => (data ?? []).length)
    );
    void load("/lessons", async () => (await fetchUnmarkedLessonCount(tenantId)) ?? 0);
    void load("/claims", () =>
      supabase
        .from("student_claims")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending")
        .then(({ count }) => count ?? 0)
    );
    void load("/unassigned", () =>
      supabase
        .from("students")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .eq("assignment_status", "unassigned")
        .eq("is_active", true)
        .then(({ count }) => count ?? 0)
    );
    return () => {
      stale = true;
    };
  }, [pathname, tenantId, sections]);

  return <NavContext.Provider value={{ pathname, sections, counts }}>{children}</NavContext.Provider>;
}
