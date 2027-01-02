"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleHelp, KeyRound, LogOut, Menu, ShieldCheck, X, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { LogoMark } from "@/components/Logo";
import { NavBadge } from "@/components/NavBadge";
import { useNav } from "@/components/NavContext";
import { TITLE_BAR_HEIGHT } from "@/components/PageHeader";
import { usePermissions } from "@/components/PermissionsProvider";
import { ReleaseVersion } from "@/components/ReleaseVersion";
import { SETTINGS_SAVED } from "@/components/settings/useSettingsForm";
import { sectionForPath, type VisibleSection } from "@/lib/adminNav";
import { ADMIN_GUIDES_URL, PRIVACY_URL } from "@/lib/guides";
import { supabase } from "@/lib/supabase";
import { clearAllDrafts } from "@/lib/settingsDrafts";
import { cn } from "@/lib/utils";

const QUIET = "text-menu-ink transition-colors hover:bg-white/10 hover:text-white";

export function Sidebar() {
  const router = useRouter();
  const { tenantId } = usePermissions();
  const { pathname, sections, counts } = useNav();
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userName, setUserName] = useState<string | null>(null);
  const [school, setSchool] = useState<string | null>(null);

  useEffect(() => {
    async function loadUser() {
      const { data } = await supabase.auth.getSession();
      if (!data.session) return;
      setUserEmail(data.session.user.email ?? null);
      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", data.session.user.id)
        .single();
      setUserName(profile?.full_name ?? null);
    }
    void loadUser();
  }, []);

  useEffect(() => {
    if (!tenantId) return;
    let stale = false;
    async function loadSchool(id: string) {
      const { data } = await supabase.from("tenants").select("display_name").eq("id", id).maybeSingle();
      if (!stale && data) setSchool(data.display_name);
    }
    const refresh = () => void loadSchool(tenantId);
    refresh();
    window.addEventListener(SETTINGS_SAVED, refresh);
    return () => {
      stale = true;
      window.removeEventListener(SETTINGS_SAVED, refresh);
    };
  }, [pathname, tenantId]);

  const [compact, setCompact] = useState(false);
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
    clearAllDrafts();
    await supabase.auth.signOut();
    router.replace("/login");
  }

  const initial = (userName ?? userEmail ?? "A").charAt(0).toUpperCase();
  const currentId = sectionForPath(pathname)?.id;

  function renderSection({ section, tabs }: VisibleSection, mini = false) {
    const active = section.id === currentId;
    const Icon = section.icon;
    return (
      <div key={section.id} className={section.id === "settings" ? "mt-2 border-t border-white/15 pt-2" : undefined}>
        <Link
          href={tabs[0].href}
          onClick={() => setMenuOpen(false)}
          title={mini ? section.label : undefined}
          data-testid={`navsection-${section.id}`}
          aria-current={active ? (pathname === tabs[0].href ? "page" : "true") : undefined}
          className={cn(
            "relative flex items-center gap-3 rounded-control px-3 py-2.5 text-body",
            mini && "justify-center",
            active ? "bg-primary font-semibold text-white" : QUIET
          )}
        >
          <Icon aria-hidden className="h-4 w-4 shrink-0" />
          <span className={mini ? "sr-only" : undefined}>{section.label}</span>
          <NavBadge
            hrefs={tabs.map((t) => t.href)}
            counts={counts}
            testId={`navsection-${section.id}-badge`}
            className={mini ? "absolute right-0.5 top-0.5 px-1 py-0" : "ml-auto"}
          />
        </Link>
      </div>
    );
  }

  const brand = (
    <div className="flex min-w-0 items-center gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-card bg-surface text-primary">
        <LogoMark className="h-6 w-6" />
      </span>
      <div className="min-w-0">
        <p data-testid="menu-school" title={school ?? undefined} className="line-clamp-2 break-words text-body font-semibold leading-tight text-white">
          {school ?? "SwimChapter"}
        </p>
        <p className="text-label text-menu-muted">{school ? "SwimChapter" : "Admin Panel"}</p>
      </div>
    </div>
  );

  const panel = (
    <>
      <nav aria-label="Main menu" className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4">
        {sections.map((s) => renderSection(s))}
      </nav>

      <div className="border-t border-white/15 p-4">
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-body font-semibold text-white">
            {initial}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-body font-medium text-white">{userName ?? "Admin"}</p>
            <p className="truncate text-label text-menu-muted">{userEmail ?? "—"}</p>
          </div>
        </div>
        <a
          href={ADMIN_GUIDES_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={cn("flex w-full items-center gap-2 rounded-control px-3 py-2 text-body", QUIET)}
        >
          <CircleHelp aria-hidden className="h-4 w-4" />
          Help
        </a>
        <Link href="/two-step/manage" className={cn("flex w-full items-center gap-2 rounded-control px-3 py-2 text-body", QUIET)}>
          <KeyRound aria-hidden className="h-4 w-4" />
          Two-step sign-in
        </Link>
        <a
          href={PRIVACY_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={cn("flex w-full items-center gap-2 rounded-control px-3 py-2 text-body", QUIET)}
        >
          <ShieldCheck aria-hidden className="h-4 w-4" />
          Privacy policy
        </a>
        <button
          onClick={handleSignOut}
          className={cn("flex w-full items-center gap-2 rounded-control px-3 py-2 text-body", QUIET)}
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
      {compact ? (
        <aside className="hidden h-screen w-16 shrink-0 flex-col bg-menu min-[800px]:flex">
          <button
            aria-label="Expand sidebar"
            onClick={() => setCompact(false)}
            className={cn("flex items-center justify-center border-b border-white/15", QUIET, TITLE_BAR_HEIGHT)}
          >
            <PanelLeftOpen size={18} />
          </button>
          <nav aria-label="Main menu" className="flex-1 space-y-1 overflow-y-auto p-2">
            {sections.map((s) => renderSection(s, true))}
          </nav>
          <a
            href={ADMIN_GUIDES_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Help"
            title="Help"
            className={cn("flex justify-center border-t border-white/15 py-4", QUIET)}
          >
            <CircleHelp aria-hidden size={16} />
          </a>
          <Link
            href="/two-step/manage"
            aria-label="Two-step sign-in"
            title="Two-step sign-in"
            className={cn("flex justify-center py-4", QUIET)}
          >
            <KeyRound aria-hidden size={16} />
          </Link>
          <a
            href={PRIVACY_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Privacy policy"
            title="Privacy policy"
            className={cn("flex justify-center py-4", QUIET)}
          >
            <ShieldCheck aria-hidden size={16} />
          </a>
          <button
            aria-label="Sign Out"
            title="Sign Out"
            onClick={handleSignOut}
            className={cn("flex justify-center py-4", QUIET)}
          >
            <LogOut size={16} />
          </button>
        </aside>
      ) : (
        <aside className="hidden h-screen w-64 shrink-0 flex-col bg-menu min-[800px]:flex">
          <div className={cn("flex items-center gap-2 border-b border-white/15 py-2 pl-5 pr-3", TITLE_BAR_HEIGHT)}>
            {brand}
            <button
              aria-label="Collapse sidebar"
              onClick={() => setCompact(true)}
              className={cn("ml-auto shrink-0 rounded-control p-1", QUIET)}
            >
              <PanelLeftClose size={17} />
            </button>
          </div>
          {panel}
        </aside>
      )}

      <header className="flex items-center justify-between gap-3 bg-menu px-4 py-3 min-[800px]:hidden">
        {brand}
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-expanded={menuOpen}
          aria-controls="admin-nav-drawer"
          data-testid="admin-menu-open"
          className="flex shrink-0 items-center gap-2 rounded-control border border-border-strong bg-surface px-3 py-2 text-body font-semibold text-ink"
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
            className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-menu shadow-float"
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/15 px-4 py-3">
              {brand}
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className={cn("shrink-0 rounded-control p-2", QUIET)}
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
