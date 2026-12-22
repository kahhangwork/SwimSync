"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Settings } from "lucide-react";
import { NavBadge } from "@/components/NavBadge";
import { useNav } from "@/components/NavContext";
import { SETTINGS_FOR, sectionForPath, tabFor } from "@/lib/adminNav";
import { cn } from "@/lib/utils";

export function SectionTabs() {
  const { pathname: page, sections, counts } = useNav();
  const pathname = tabFor(page);
  const row = useRef<HTMLElement>(null);
  const id = sectionForPath(pathname)?.id;
  const here = sections.find(({ section }) => section.id === id);
  const settings = sections.flatMap(({ tabs }) => tabs).find(({ href }) => href === SETTINGS_FOR[pathname]);
  const shown = here !== undefined && here.section.id !== "settings" && (here.tabs.length > 1 || settings) && here.tabs.some(({ href }) => href === pathname);

  useEffect(() => {
    const tab = row.current?.querySelector<HTMLElement>("[aria-current]");
    if (row.current && tab) row.current.scrollLeft = Math.max(0, tab.offsetLeft - (row.current.clientWidth - tab.offsetWidth) / 2);
  }, [pathname, shown]);

  if (!shown) return null;

  return (
    <nav
      ref={row}
      data-testid="section-tabs"
      aria-label={`${here.section.label} pages`}
      className="relative -mx-4 -mt-5 mb-5 flex gap-5 overflow-x-auto overflow-y-hidden border-b border-border bg-surface px-4 min-[800px]:-mx-8 min-[800px]:px-8"
    >
      {here.tabs.map(({ href, label }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 text-body transition-colors",
              active
                ? "border-primary font-semibold text-ink"
                : "border-transparent text-ink-secondary hover:text-ink"
            )}
          >
            {label}
            <NavBadge hrefs={[href]} counts={counts} />
          </Link>
        );
      })}
      {settings && (
        <Link href={settings.href} className="ml-auto flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap pl-4 text-body font-medium text-primary hover:underline">
          <Settings aria-hidden className="h-4 w-4" />
          {settings.label}
        </Link>
      )}
    </nav>
  );
}
