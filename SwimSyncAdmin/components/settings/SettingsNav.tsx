"use client";

import { useState } from "react";
import Link from "next/link";
import { useNav } from "@/components/NavContext";
import { isUnder, sectionForPath, type NavItem } from "@/lib/adminNav";
import { cn } from "@/lib/utils";

export const SETTINGS_INDEX: Record<string, { group: string; find: string }> = {
  "/settings/setup": { group: "Start here", find: "get started first steps" },
  "/business": { group: "Business", find: "school name join code" },
  "/admins": { group: "Business", find: "permissions access invite co-admin front desk role" },
  "/roles": { group: "Business", find: "permissions access invite co-admin front desk role" },
  "/settings/class-types": { group: "Teaching", find: "category categories max students capacity trial price default package" },
  "/locations": { group: "Teaching", find: "pool address venue" },
  "/levels": { group: "Teaching", find: "skills grading scale" },
  "/settings/progress": { group: "Teaching", find: "progress coach how often every weeks months reminder" },
  "/settings/packages": { group: "Money", find: "running low expiry end date product price lessons default holiday extension" },
  "/settings/invoices": { group: "Money", find: "uen mobile qr automatic billing day days to pay overdue" },
  "/settings/missed-lessons": { group: "Money", find: "absent absence notice charge no show hours" },
  "/settings/coach-pay": { group: "Money", find: "wages payroll rain pay day" },
  "/settings/referrals": { group: "Money", find: "discount reward friend code" },
};

type Entry = { label: string; pages: NavItem[] };

function entriesOf(tabs: NavItem[]): Entry[] {
  const byLabel = new Map<string, NavItem[]>();
  for (const tab of tabs) byLabel.set(tab.label, [...(byLabel.get(tab.label) ?? []), tab]);
  return [...byLabel].map(([label, pages]) => ({ label, pages }));
}

export function SettingsNav() {
  const { pathname, sections } = useNav();
  const [search, setSearch] = useState("");
  const settings = sections.find(({ section }) => section.id === "settings");
  if (!settings || sectionForPath(pathname)?.id !== "settings") return null;

  const term = search.trim().toLowerCase();
  const shown = entriesOf(settings.tabs).flatMap((entry) => {
    const { group, find } = SETTINGS_INDEX[entry.pages[0].href];
    const named = entry.label.toLowerCase().includes(term);
    const word = named ? undefined : find.split(" ").find((w) => w.includes(term)) ?? (find.includes(term) ? term : undefined);
    return named || word ? [{ ...entry, group, word }] : [];
  });

  return (
    <div className="max-h-44 shrink-0 overflow-y-auto border-b border-border bg-surface p-3 min-[800px]:h-screen min-[800px]:max-h-none min-[800px]:w-56 min-[800px]:border-b-0 min-[800px]:border-r">
      <input
        type="search"
        aria-label="Find a setting"
        placeholder="Find a setting"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="mb-2 h-9 w-full rounded-control border border-border-strong bg-surface px-3 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
      />
      <nav data-testid="section-tabs" aria-label="Settings pages">
        {shown.map(({ label, pages, group, word }, i) => (
          <div key={label}>
            {!term && group !== shown[i - 1]?.group && (
              <p className="px-2 pb-1 pt-3 text-label font-medium text-ink-muted">{group}</p>
            )}
            <Link
              href={pages[0].href}
              aria-current={pages.some((p) => isUnder(pathname, p.href)) ? "page" : undefined}
              className={cn(
                "block rounded-control px-2 py-1.5 text-body transition-colors",
                pages.some((p) => isUnder(pathname, p.href))
                  ? "bg-selected font-semibold text-ink"
                  : "text-ink-secondary hover:bg-ground hover:text-ink"
              )}
            >
              {label}
              {word && <span className="block text-label font-normal text-ink-muted">has {word}</span>}
            </Link>
          </div>
        ))}
      </nav>
      {shown.length === 0 && <p className="px-2 py-2 text-body text-ink-muted">No setting matches.</p>}
    </div>
  );
}
