import { ListCount } from "@/components/ListCount";
import { TableFilters } from "@/components/TableFilters";
import { InfoTip } from "@/components/ui/InfoTip";
import { Segmented } from "@/components/ui/Segmented";
import { SearchBox, Toolbar } from "@/components/ui/Toolbar";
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
  const options: { key: Show; label: string; count?: number | null }[] = [
    { key: "all", label: "All families" },
    { key: "monthly", label: "Monthly students", count: summary?.monthly },
    { key: "package", label: "Package students", count: summary?.package },
  ];
  if (canSeePackages) options.push({ key: "mismatch", label: "Doesn't match", count: summary?.mismatch });

  return (
    <>
      <Toolbar>
        <SearchBox label="Search parent or child" className="w-56" value={query.search} onChange={search => list.change({ search })} />
        <Segmented<Show>
          label="Families shown"
          value={show}
          options={options.map(({ key, label, count }) => ({
            value: key, label: typeof count === "number" ? `${label} (${count})` : label,
          }))}
          onChange={setShow}
        />
        {canSeePackages && (
          <span className="-ml-3"><InfoTip about="Doesn't match" text="The tag says one thing and the packages say another." /></span>
        )}
        <TableFilters<OverviewColumn>
          key={model.filterRevision}
          columns={canSeePackages ? columns : columns.filter(column => column.key !== "lessons_left")}
          filters={query.filters}
          loadChoices={list.loadChoices}
          onChange={list.setFilters}
          onClear={model.clearAll}
          narrowed={narrowed}
        />
      </Toolbar>
      <ListCount className="mb-3 min-h-5" noun="families" total={list.page?.scopeTotal} shown={list.page?.total} narrowed={narrowed} />
    </>
  );
}
