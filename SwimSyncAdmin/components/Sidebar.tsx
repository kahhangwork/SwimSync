"use client";

import { ReleaseVersion } from "@/components/ReleaseVersion";
import { useEffect, useState } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, ChevronDown, Menu, X, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { fetchUnmarkedLessonCount } from "@/lib/unmarkedLessonCount";
import { TITLE_BAR_HEIGHT } from "@/components/PageHeader";
import { Logo } from "@/components/Logo";
import { Tag, type Tone } from "@/components/ui/Tag";
import {
  groupedNavFor,
  groupIdForPath,
  NAV_GROUPS,
  type NavItem,
} from "@/lib/adminNav";

const NAV_OPEN_KEY = "swimsync-admin-nav-open";

function badgeTitle(href: string, count: number): string {
  if (href === "/invoices") {
    return `${count} lesson line${count === 1 ? "" : "s"} recorded after billing — nobody has been billed for them`;
  }
  if (href === "/claims") {
    return `${count} parent${count === 1 ? " is" : "s are"} waiting — they cannot add that child until you decide`;
  }
  if (href === "/lessons") {
    return `${count} lesson${count === 1 ? "" : "s"} below today still need${count === 1 ? "s" : ""} marking`;
  }
  if (href === "/unassigned") {
    return `${count} child${count === 1 ? "" : "ren"} not yet assigned to a class`;
  }
  return `${count}`;
}

const BADGE_TONE: Record<string, Tone> = {
  "/lessons": "danger",
  "/invoices": "warning",
  "/claims": "warning",
  "/unassigned": "warning",
};
const SEVERITY: Tone[] = ["neutral", "info", "warning", "danger"];
function loudest(hrefs: string[]): Tone {
  return hrefs.reduce<Tone>((t, h) => {
    const c = BADGE_TONE[h] ?? "warning";
    return SEVERITY.indexOf(c) > SEVERITY.indexOf(t) ? c : t;
  }, "neutral");
}



export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userName, setUserName] = useState<string | null>(null);
  const [tenantId, setTenantId] = useState<string | null | undefined>(undefined);
  const [pendingClaims, setPendingClaims] = useState(0);
  const [orphanLines, setOrphanLines] = useState(0);
  const [needsMarking, setNeedsMarking] = useState(0);
  const [unassignedStudents, setUnassignedStudents] = useState(0);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) return;
      setUserEmail(data.session.user.email ?? null);
      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name, tenant_id")
        .eq("id", data.session.user.id)
        .single();
      setUserName(profile?.full_name ?? null);
      setTenantId((profile?.tenant_id as string | null) ?? null);
    });
  }, []);

  useEffect(() => {
    if (!tenantId) return;
    let stale = false;
    supabase
      .rpc("unbilled_sealed_lessons", { p_tenant: tenantId })
      .then(({ data }) => {
        if (!stale) setOrphanLines((data ?? []).length);
      });
    return () => {
      stale = true;
    };
  }, [pathname, tenantId]);

  useEffect(() => {
    if (!tenantId) return;
    let stale = false;
    fetchUnmarkedLessonCount(tenantId).then((n) => {
      if (!stale) setNeedsMarking(n ?? 0);
    });
    return () => {
      stale = true;
    };
  }, [pathname, tenantId]);

  useEffect(() => {
    let stale = false;
    supabase
      .from("student_claims")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending")
      .then(({ count }) => {
        if (!stale) setPendingClaims(count ?? 0);
      });
    return () => {
      stale = true;
    };
  }, [pathname]);

  useEffect(() => {
    if (!tenantId) return;
    let stale = false;
    supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("assignment_status", "unassigned")
      .eq("is_active", true)
      .then(({ count }) => {
        if (!stale) setUnassignedStudents(count ?? 0);
      });
    return () => {
      stale = true;
    };
  }, [pathname, tenantId]);

  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());

  useEffect(() => {
    try {
      const raw = localStorage.getItem(NAV_OPEN_KEY);
      if (!raw) return;
      const known = new Set(NAV_GROUPS.map((g) => g.id));
      const ids = (JSON.parse(raw) as string[]).filter((id) => known.has(id));
      setOpenGroups(new Set(ids));
    } catch {
    }
  }, []);

  useEffect(() => {
    const id = groupIdForPath(pathname);
    if (!id) return;
    setOpenGroups((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev).add(id);
      try {
        localStorage.setItem(NAV_OPEN_KEY, JSON.stringify([...next]));
      } catch {
      }
      return next;
    });
  }, [pathname]);

  function toggleGroup(id: string) {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        localStorage.setItem(NAV_OPEN_KEY, JSON.stringify([...next]));
      } catch {
      }
      return next;
    });
  }

  const [compact,collapse]=useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => setMenuOpen(false), [pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  const initial = (userName ?? userEmail ?? "A").charAt(0).toUpperCase();

  const badges: Record<string, number> = {
    "/invoices": orphanLines,
    "/claims": pendingClaims,
    "/lessons": needsMarking,
    "/unassigned": unassignedStudents,
  };

  const { status: permsStatus, perms } = usePermissions();
  const grouped =
    tenantId === undefined || permsStatus === "loading"
      ? { topLevel: [] as NavItem[], groups: [] as ReturnType<typeof groupedNavFor>["groups"] }
      : groupedNavFor(tenantId, perms);

  function isActive(href: string): boolean {
    return pathname === href || pathname.startsWith(href + "/");
  }

  function renderLink(item: NavItem,mini=false) {
    const active = isActive(item.href);
    const Icon = item.icon;
    const count = badges[item.href] ?? 0;
    return (
      <Link
        key={item.href}
        title={mini?item.label:undefined}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex items-center gap-3 rounded-control px-3 py-2 text-body transition-colors",
          active
            ? "bg-selected font-semibold text-ink"
            : "text-ink-secondary hover:bg-selected hover:text-ink"
        )}
      >
        <Icon
          className={cn(
            "h-4 w-4 shrink-0",
            active ? "text-ink" : "text-ink-muted"
          )}
        />
        <span className={mini?"sr-only":undefined}>{item.label}</span>
        {count > 0 && (
          <Tag
            tone={BADGE_TONE[item.href] ?? "warning"}
            className={mini?"absolute right-1 text-label":"ml-auto"}
            title={badgeTitle(item.href, count)}
          >
            {count}
          </Tag>
        )}
      </Link>
    );
  }

  const brand = (
    <div className="flex items-center gap-3">
      <Logo size="sm" />
      <div>
        <p className="text-headline font-semibold text-ink">SwimSync</p>
        <p className="text-label text-ink-muted">Admin Panel</p>
      </div>
    </div>
  );

  const panel = (
    <>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
        {grouped.topLevel.map(item=>renderLink(item))}

        {grouped.groups.map(({ group, items }) => {
          const open = openGroups.has(group.id);
          const containsActive = items.some((it) => isActive(it.href));
          const badged = items.filter((it) => (badges[it.href] ?? 0) > 0);
          const groupCount = badged.reduce((n, it) => n + badges[it.href], 0);
          return (
            <div key={group.id}>
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={open}
                aria-controls={`navgroup-${group.id}`}
                data-testid={`navgroup-${group.id}`}
                className={cn(
                  "flex w-full items-center gap-3 rounded-control px-3 py-2 text-body transition-colors",
                  containsActive && !open
                    ? "font-semibold text-ink"
                    : "text-ink-secondary hover:bg-selected hover:text-ink"
                )}
              >
                <ChevronDown
                  aria-hidden
                  className={cn(
                    "h-4 w-4 shrink-0 text-ink-muted transition-transform",
                    open ? "" : "-rotate-90"
                  )}
                />
                {group.label}
                {!open && groupCount > 0 && (
                  <Tag
                    data-testid={`navgroup-${group.id}-badge`}
                    tone={loudest(badged.map((it) => it.href))}
                    className="ml-auto"
                    title={badged
                      .map((it) => badgeTitle(it.href, badges[it.href]))
                      .join("; ")}
                  >
                    {groupCount}
                  </Tag>
                )}
              </button>
              {open && (
                <div
                  id={`navgroup-${group.id}`}
                  role="list"
                  className="mt-0.5 space-y-0.5 pl-3"
                >
                  {items.map(item=>renderLink(item))}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="border-t border-border p-4">
        <div className="flex items-center gap-3 mb-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-selected text-ink text-body font-semibold">
            {initial}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-body font-medium text-ink truncate">
              {userName ?? "Admin"}
            </p>
            <p className="text-label text-ink-muted truncate">
              {userEmail ?? "—"}
            </p>
          </div>
        </div>
        <button
          onClick={handleSignOut}
          className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-body text-status-danger-text hover:bg-status-danger-bg transition-colors"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
        <ReleaseVersion />
      </div>
    </>
  );

  return (
    <>
      {compact?<aside className="hidden h-screen w-16 shrink-0 flex-col border-r border-border bg-ground min-[800px]:flex">
        <button aria-label="Expand sidebar" onClick={()=>collapse(false)} className={cn("flex items-center justify-center border-b border-border",TITLE_BAR_HEIGHT)}><PanelLeftOpen size={18}/></button>
        <nav className="flex-1 space-y-1 overflow-y-auto p-2">
          {[...grouped.topLevel,...grouped.groups.flatMap(g=>g.items)].map(item=>renderLink(item,true))}
        </nav>
        <button aria-label="Sign Out" title="Sign Out" onClick={handleSignOut} className="flex justify-center border-t border-border py-4 text-status-danger-text"><LogOut size={16}/></button>
      </aside>:<aside className="hidden h-screen w-64 shrink-0 flex-col border-r border-border bg-ground min-[800px]:flex">
        <div className={cn("flex items-center border-b border-border px-6", TITLE_BAR_HEIGHT)}>{brand}<button className="ml-auto p-1" aria-label="Collapse sidebar" onClick={()=>collapse(true)}><PanelLeftClose size={17}/></button></div>
        {panel}
      </aside>}

      <header className="flex items-center justify-between border-b border-border bg-ground px-4 py-3 min-[800px]:hidden">
        {brand}
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-expanded={menuOpen}
          aria-controls="admin-nav-drawer"
          data-testid="admin-menu-open"
          className="flex items-center gap-2 rounded-control border border-border-strong bg-surface px-3 py-2 text-body font-semibold text-ink"
        >
          <Menu aria-hidden className="h-4 w-4" />
          Menu
        </button>
      </header>
      {menuOpen && (
        <div className="fixed inset-0 z-50 min-[800px]:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMenuOpen(false)} aria-hidden />
          <aside
            id="admin-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-ground shadow-float"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              {brand}
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="rounded-control p-2 text-ink-secondary hover:bg-selected"
              >
                <X aria-hidden className="h-4 w-4" />
              </button>
            </div>
            {panel}
          </aside>
        </div>
      )}
    </>
  );
}
