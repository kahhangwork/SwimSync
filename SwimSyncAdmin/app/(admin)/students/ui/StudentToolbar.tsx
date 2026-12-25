
import { InfoTip } from "@/components/ui/InfoTip";
import { Segmented } from "@/components/ui/Segmented";
import { Toolbar } from "@/components/ui/Toolbar";
import Link from "next/link";
import { STATUS_FILTERS } from "../constants";
import type { SearchField } from "../types";

export type StudentToolbarProps = {
  search: string;
  onSearch: (v: string) => void;
  searchField: SearchField;
  onSearchField: (v: SearchField) => void;
  statusFilter: typeof STATUS_FILTERS[number];
  onStatusFilter: (v: typeof STATUS_FILTERS[number]) => void;
  unclaimedCount: number;
  unclaimedOnly: boolean;
  onToggleUnclaimed: () => void;
  missedCount: number;
  missedOnly: boolean;
  onToggleMissed: () => void;
  lowOnly: boolean;
  onToggleLow: () => void;
  threshold: string;
  expiryDays: string;
  showPackages?:boolean;
  filters?: React.ReactNode;
  action?: React.ReactNode;
  count?: React.ReactNode;
  columns?: React.ReactNode;
};

export function StudentToolbar(p: StudentToolbarProps) {
  return (
    <>
    <Toolbar end={p.action}>
      <div className="flex h-9 overflow-hidden rounded-control border border-border-strong bg-surface focus-within:ring-2 focus-within:ring-primary">
        <select
          value={p.searchField}
          onChange={(e) => p.onSearchField(e.target.value as SearchField)}
          className="border-r border-border-strong bg-ground px-2 text-body text-ink-secondary focus:outline-none"
          aria-label="Search by"
        >
          <option value="student">Student</option>
          <option value="parent">Parent</option>
        </select>
        <input
          type="text"
          placeholder={p.searchField === "parent" ? "Search parent name…" : "Search student name…"}
          value={p.search}
          onChange={(e) => p.onSearch(e.target.value)}
          className="w-44 px-3 text-body placeholder:text-ink-muted focus:outline-none"
        />
      </div>
      <Segmented
        label="Which students"
        value={p.statusFilter}
        options={STATUS_FILTERS.map((f) => ({ value: f, label: f }))}
        onChange={p.onStatusFilter}
      />
      {p.filters}
    </Toolbar>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      {p.count}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {p.showPackages!==false&&<button
          onClick={p.onToggleLow}
          aria-pressed={p.lowOnly}
          className={`h-9 rounded-control px-3 text-label font-semibold transition-colors ${
            p.lowOnly
              ? "bg-selected text-ink border border-border-strong"
              : "bg-surface border border-border text-ink-secondary hover:bg-ground"
          }`}
        >
          Package running low
        </button>}
        {p.showPackages !== false && <InfoTip about="low packages" text="The balance includes lessons attended but not yet invoiced. Use this filter to find families due for renewal." />}
        {p.lowOnly && (
          <span className="text-label text-ink-secondary">
            at {p.threshold} lessons or fewer, or expiring within {p.expiryDays} days ·{" "}
            <Link href="/settings/packages" className="font-semibold text-primary hover:underline">
              Change in Packages for sale
            </Link>
          </span>
        )}
        {(p.missedCount > 0 || p.missedOnly) && (
          <button
            onClick={p.onToggleMissed}
            aria-pressed={p.missedOnly}
            className={`h-9 rounded-control px-3 text-label font-semibold transition-colors ${
              p.missedOnly
                ? "bg-selected text-ink border border-border-strong"
                : "bg-surface border border-border text-ink-secondary hover:bg-ground"
            }`}
          >
            Missed 2 in a row ({p.missedCount})
          </button>
        )}
        {(p.missedCount > 0 || p.missedOnly) && <InfoTip about="missed lessons" text="These children missed at least 2 lessons in a row in the same class, and nobody told the school. It clears when the child comes, the family tells you, or the child leaves the class." />}
        {(p.unclaimedCount > 0 || p.unclaimedOnly) && (
          <button
            onClick={p.onToggleUnclaimed}
            aria-pressed={p.unclaimedOnly}
            className={`h-9 rounded-control px-3 text-label font-semibold transition-colors ${
              p.unclaimedOnly
                ? "bg-selected text-ink border border-border-strong"
                : "bg-surface border border-border text-ink-secondary hover:bg-ground"
            }`}
          >
            No parent account ({p.unclaimedCount})
          </button>
        )}
        {(p.unclaimedCount > 0 || p.unclaimedOnly) && <InfoTip about="unclaimed students" text="These children were added before the family registered. Unresolved billable lessons keep the month open until the family is linked or payment is settled." />}
        {p.columns}
      </div>
    </div>
    </>
  );
}
