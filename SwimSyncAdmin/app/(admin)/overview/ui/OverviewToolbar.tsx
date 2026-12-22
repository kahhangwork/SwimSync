import { ListCount } from "@/components/ListCount";
import { TableFilters } from "@/components/TableFilters";
import { InfoTip } from "@/components/ui/InfoTip";
import type { useOverview } from "../domain/useOverview";
import type { OverviewColumn, Show } from "../types";

const columns = [
  { key: "parent_name", label: "Family" }, { key: "owed", label: "Owes" },
  { key: "lessons_left", label: "Package lessons left" }, { key: "credit", label: "Credit waiting" },
  { key: "children", label: "Children" },
] satisfies { key: OverviewColumn; label: string }[];

export function OverviewToolbar({ model }: { model: ReturnType<typeof useOverview> }) {
  const { list, summary, canSeePackages, narrowed, show, setShow } = model;
  const { query } = list;
  const buttons: { key: Show; label: string; count?: number | null }[] = [
    { key: "all", label: "All families" },
    { key: "monthly", label: "Monthly students", count: summary?.monthly },
    { key: "package", label: "Package students", count: summary?.package },
  ];
  if (canSeePackages) buttons.push({ key: "mismatch", label: "Doesn't match", count: summary?.mismatch });

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          type="text"
          aria-label="Search by parent or child name"
          placeholder="Search by parent or child name..."
          value={query.search}
          onChange={(e) => list.change({ search: e.target.value })}
          className="w-72 rounded-control border border-border-strong bg-surface px-4 py-2.5 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <div className="flex flex-wrap items-center gap-1.5">
          {buttons.map(({ key, label, count }) => (
            <button
              key={key}
              type="button"
              aria-pressed={show === key}
              onClick={() => setShow(key)}
              className={`rounded-control px-3 py-2 text-label font-semibold transition-colors ${
                show === key
                  ? "bg-selected text-ink border border-border-strong"
                  : "bg-surface border border-border text-ink-secondary hover:bg-ground"
              }`}
            >
              {typeof count === "number" ? `${label} (${count})` : label}
            </button>
          ))}
          {canSeePackages && (
            <InfoTip about="Doesn't match" text="The tag says one thing and the packages say another." />
          )}
        </div>
        <TableFilters<OverviewColumn>
          key={model.filterRevision}
          columns={canSeePackages ? columns : columns.filter(column => column.key !== "lessons_left")}
          filters={query.filters}
          loadChoices={list.loadChoices}
          onChange={list.setFilters}
          onClear={model.clearAll}
          narrowed={narrowed}
        />
      </div>
      <div className="mb-2 min-h-5">
        <ListCount noun="families" total={list.page?.scopeTotal} shown={list.page?.total} narrowed={narrowed} />
      </div>
    </>
  );
}
