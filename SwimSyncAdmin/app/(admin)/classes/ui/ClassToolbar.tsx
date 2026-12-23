import { Tag } from "@/components/ui/Tag";
import { SearchBox, Toolbar } from "@/components/ui/Toolbar";
import { TableFilters } from "@/components/TableFilters";
import type { useClassList } from "../domain/useClassList";
import type { ClassColumn } from "../types";

const columns = [
  { key: "title", label: "Class Name" }, { key: "coach_name", label: "Coach" },
  { key: "day_of_week", label: "Day" }, { key: "start_time", label: "Time" },
  { key: "location_name", label: "Location" }, { key: "price_per_lesson", label: "Rate" },
  { key: "student_count", label: "Students" },
] satisfies { key: ClassColumn; label: string }[];

export function ClassToolbar({
  model,
  seesPrice,
  retireError,
  retireFor,
  action,
  count,
}: {
  model: ReturnType<typeof useClassList>;
  seesPrice: boolean;
  retireError: string | null;
  retireFor: unknown | null;
  action?: React.ReactNode;
  count?: React.ReactNode;
}) {
  const { list, locationOptions, locationFilter, showRetired } = model;
  const { query } = list;
  const retiredCount = model.summary?.retired ?? 0;
  const multiple = (query.filters.location_name?.length ?? 0) > 1;
  const unavailable = locationFilter && !locationOptions.some(option => option.id === locationFilter);
  return (
    <>
      <Toolbar end={action}>
        <SearchBox label="Search by class name or coach" placeholder="Search class or coach" value={query.search} onChange={search => list.change({ search })} />
        {locationOptions.length > 1 && (
          <select
            aria-label="Location"
            value={multiple ? "multiple" : locationFilter}
            onChange={(e) => model.setLocationFilter(e.target.value)}
            className="h-9 max-w-[12rem] rounded-control border border-border-strong bg-surface px-2 text-body focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">All locations</option>
            {multiple && <option value="multiple" disabled>Multiple locations</option>}
            {unavailable && <option value={locationFilter} disabled>Unavailable location</option>}
            {locationOptions.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        )}
        {model.locationError && !list.error && (
          <span role="alert" className="text-body text-status-danger-text">
            Could not load locations. <button type="button" onClick={model.load}>Retry</button>
          </span>
        )}
        <label className="inline-flex items-center gap-2 text-body text-ink-secondary">
          <input
            type="checkbox"
            checked={showRetired}
            onChange={(e) => model.setShowRetired(e.target.checked)}
            className="h-4 w-4 rounded-control border-border-strong text-primary focus:ring-primary"
          />
          Show retired classes
          {retiredCount > 0 && (
            <Tag tone="neutral">{retiredCount}</Tag>
          )}
        </label>
        <TableFilters<ClassColumn>
          columns={seesPrice ? columns : columns.filter(({ key }) => key !== "price_per_lesson")}
          filters={query.filters}
          loadChoices={list.loadChoices}
          onChange={list.setFilters}
          onClear={model.clearAll}
          narrowed={!!query.search || showRetired}
        />
        {count}
      </Toolbar>

      {retireError && retireFor === null && (
        <div className="mb-4 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
          {retireError}
        </div>
      )}
    </>
  );
}
