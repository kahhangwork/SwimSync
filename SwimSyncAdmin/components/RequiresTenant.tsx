"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { accessForPath, hasTenant, isUnder, scopeForPath, seesPage } from "@/lib/adminNav";
import { can, AREA_LABELS } from "@/lib/permissions";
import { usePermissions } from "@/components/PermissionsProvider";
import { PageHeader } from "@/components/PageHeader";


type GateProfile = {
  role: string | null;
  tenant_id: string | null;
  admin_disabled_at: string | null;
};

export function RequiresTenant({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [profile, setProfile] = useState<GateProfile | null | undefined>(
    undefined
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return;
      const { data } = await supabase
        .from("profiles")
        .select("role, tenant_id, admin_disabled_at")
        .eq("id", auth.user.id)
        .maybeSingle();
      if (!cancelled) setProfile((data as GateProfile | null) ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const { status: permsStatus, perms } = usePermissions();
  const resolved = profile !== undefined && permsStatus === "ready";
  const tenantId = profile?.tenant_id ?? null;

  const wrongApp =
    resolved && (profile?.role === "coach" || profile?.role === "parent");

  const suspended =
    resolved &&
    !wrongApp &&
    profile?.role === "tenant_admin" &&
    !!profile?.admin_disabled_at;

  const needsTenant = scopeForPath(pathname) === "tenant";
  const refused =
    resolved && !wrongApp && !suspended && needsTenant && !hasTenant(tenantId);

  const page = needsTenant ? accessForPath(pathname) : { area: null };
  const { area, sharedWith } = page;
  const roleRefused =
    resolved && !wrongApp && !suspended && !refused && !seesPage(perms, page);
  const viewOnly =
    resolved && !roleRefused && area !== null && !(can(perms, area, "edit") && (!sharedWith || can(perms, sharedWith, "edit")));

  const redirecting = refused && pathname === "/dashboard";
  useEffect(() => {
    if (redirecting) router.replace("/platform");
  }, [redirecting, router]);

  if (!resolved || redirecting) {
    return <div className="p-6 text-ink-muted">Loading…</div>;
  }

  if (wrongApp) {
    return (
      <div>
        <PageHeader title="Not this app" />
        <div className="rounded-card border border-border bg-surface p-6 text-body text-ink-secondary">
          <p className="mb-2 font-semibold text-ink">
            This is the admin panel.
          </p>
          <p>
            Your account is a {profile?.role === "coach" ? "coach" : "parent"}{" "}
            account — please use the SwimChapter app instead. Marking attendance,
            your classes and your pay all live there.
          </p>
        </div>
      </div>
    );
  }

  if (suspended) {
    return (
      <div>
        <PageHeader title="Access suspended" />
        <div className="rounded-card border border-border bg-surface p-6 text-body text-ink-secondary">
          <p className="mb-2 font-semibold text-ink">
            Your admin access has been suspended.
          </p>
          <p>
            The business owner has deactivated your admin account. If you think
            this is a mistake, contact them directly.
          </p>
        </div>
      </div>
    );
  }

  if (refused) {
    return (
      <div>
        <PageHeader title="Not this account" />
        <div className="rounded-card border border-border bg-surface p-6 text-body text-ink-secondary">
          <p className="mb-2 font-semibold text-ink">
            This page shows a single business.
          </p>
          <p>
            Your account administers none — it operates the platform. Everything
            cross-tenant lives on{" "}
            <a
              href="/platform"
              className="font-medium text-primary hover:underline"
            >
              Platform
            </a>
            .
          </p>
        </div>
      </div>
    );
  }

  if (roleRefused && area) {
    return (
      <div>
        <PageHeader title="Not in your role" />
        <div className="rounded-card border border-border bg-surface p-6 text-body text-ink-secondary">
          <p className="mb-2 font-semibold text-ink">
            Your role doesn&apos;t include this page.
          </p>
          <p>
            It belongs to {AREA_LABELS[area]}{sharedWith && ` and ${AREA_LABELS[sharedWith]}`}. If you need it, ask the business
            owner to change your role.
          </p>
        </div>
      </div>
    );
  }

  if (viewOnly) {
    return (
      <>
        <div
          role="status"
          className="mb-4 min-[800px]:mb-8 rounded-card border border-status-warning-border bg-status-warning-bg px-4 py-2 text-body text-status-warning-text"
        >
          {isUnder(pathname, "/coaches") && can(perms, "wages", "edit")
            ? "View only — your role can change pay rates here, and nothing else."
            : isUnder(pathname, "/settings/class-types") && can(perms, "pricing", "edit")
              ? "View only — your role can change trial prices here, and nothing else."
              : isUnder(pathname, "/classes") && can(perms, "pricing", "edit")
                ? "View only — your role can change class prices here, and nothing else."
                : sharedWith
                  ? `View only — changing this needs edit access to both ${AREA_LABELS[area!]} and ${AREA_LABELS[sharedWith]}.`
                  : "View only — your role can't change this."}
        </div>
        {children}
      </>
    );
  }

  return <>{children}</>;
}
