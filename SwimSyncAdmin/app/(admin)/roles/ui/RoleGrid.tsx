
import { useId, useMemo } from "react";
import { Th } from "@/components/Table";
import { TableFilters } from "@/components/TableFilters";
import { useLocalTable, type LocalColumn } from "@/components/useLocalTable";

import { ADMIN_AREAS, ADMIN_LEVELS, AREA_HINTS, AREA_LABELS, gridProblem, type AdminArea, type AdminLevel, type Grid } from "@/lib/permissions";

const LEVEL_LABEL: Record<AdminLevel, string> = { none: "None", view: "View", edit: "Edit" };

type Column = "area" | AdminLevel;
const identity = (area: AdminArea) => area;

export function RoleGrid({ grid, saved, onChange }: { grid: Grid; saved?: Grid; onChange?: (g: Grid) => void }) {
  const original = saved ?? grid;
  const columns = useMemo<LocalColumn<AdminArea, Column>[]>(() => [
    {
      key: "area", label: "Area", text: area => AREA_LABELS[area], value: identity,
      search: (area, term) => !ADMIN_LEVELS.some(level => level === term) &&
        [AREA_LABELS[area], AREA_HINTS[area]].some(text => text.toLowerCase().includes(term)),
    },
    ...ADMIN_LEVELS.map((level): LocalColumn<AdminArea, Column> => ({
      key: level, label: LEVEL_LABEL[level],
      text: area => original[area] === level ? "Selected" : "Not selected",
      sort: area => original[area] === level ? 0 : 1,
      search: (area, term) => original[area] === level && level.includes(term),
    })),
  ], [original]);
  const table = useLocalTable(ADMIN_AREAS, columns, identity, { key: "area", dir: "asc" });
  const problem = onChange ? gridProblem(grid) : null;
  const gridId = useId();
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <input
          type="text"
          aria-label="Search areas"
          placeholder="Search areas…"
          value={table.search}
          onChange={e => table.onSearch(e.target.value)}
          className="w-44 rounded-control border border-border-strong bg-surface px-3 py-2 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <TableFilters {...table.filterProps} />
      </div>
      {onChange && (
        <p className="mb-2 text-label text-ink-muted">
          Search, filters and sorting use the original permissions. Save role applies changes to all areas, including hidden ones.
        </p>
      )}
      <table className="w-full text-body">
        <thead>
          <tr className="text-left text-label uppercase tracking-wide text-ink-muted">
            {columns.map(column => (
              <Th key={column.key} sort={table.sort} sortKey={column.key}
                className={column.key === "area" ? "w-auto px-0 py-2" : "w-16 px-1 py-2 text-center"}>
                {column.label}
              </Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {!table.total && <tr><td colSpan={4} className="py-3 text-ink-muted">No matching areas.</td></tr>}
          {table.visible.map((area) => (
            <tr key={area} className="border-t border-border">
              <td className="py-2 pr-3">
                <div className="font-medium text-ink">{AREA_LABELS[area]}</div>
                <div className="text-ink-secondary">{AREA_HINTS[area]}</div>
              </td>
              {ADMIN_LEVELS.map((level) => (
                <td key={level} className="text-center">
                  <input
                    type="radio"
                    name={`${gridId}-area-${area}`}
                    aria-label={`${AREA_LABELS[area]}: ${LEVEL_LABEL[level]}`}
                    checked={grid[area] === level}
                    disabled={!onChange}
                    onChange={() => onChange?.({ ...grid, [area]: level })}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {problem && <p className="mt-2 text-body text-status-warning-text">{problem}</p>}
    </div>
  );
}
