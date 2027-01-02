"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { sortRows, type SortDir, type SortValue } from "@/lib/tableSort";

const CELL = {
  first: "isolate [&_:is(th,td):first-child]:sticky [&_:is(th,td):first-child]:left-0 [&_:is(th,td):first-child]:z-10 [&_:is(th,td):first-child]:border-r [&_:is(th,td):first-child]:border-border [&_th:first-child]:bg-ground [&_td:first-child]:bg-surface",
  last: "[&_:is(th,td):last-child]:sticky [&_:is(th,td):last-child]:right-0 [&_:is(th,td):last-child]:z-10 [&_:is(th,td):last-child]:border-l [&_:is(th,td):last-child]:border-border [&_th:last-child]:bg-ground [&_td:last-child]:bg-surface",
  open: "[&_td:has([aria-expanded=true])]:!z-20 [&_td[colspan]]:!static [&_td[colspan]]:!border-x-0",
};
const PINNED = { first: `${CELL.first} ${CELL.open}`, both: `${CELL.first} ${CELL.last} ${CELL.open}` };

export function Table({ children, className, pinned }: {
  children: React.ReactNode;
  className?: string;
  pinned?: keyof typeof PINNED;
}) {
  return (
    <div className={cn("w-full overflow-x-auto rounded-card border border-border bg-surface", pinned && PINNED[pinned], className)}>
      <table className="w-full text-body">
        {children}
      </table>
    </div>
  );
}

export function Thead({ children }: { children: React.ReactNode }) {
  return (
    <thead className="border-b border-border bg-ground">
      <tr>{children}</tr>
    </thead>
  );
}

export function Th({
  children,
  className,
  wrap,
  sort,
  sortKey,
  firstDir = "asc",
}: {
  children: React.ReactNode;
  className?: string;
  wrap?: boolean;
  sort?: TableSort<any>; // db-any-ok: generic
  sortKey?: string;
  firstDir?: SortDir;
}) {
  const sortable = Boolean(sort && sortKey);
  const active = sortable && sort!.key === sortKey;

  return (
    <th
      aria-sort={active ? (sort!.dir === "asc" ? "ascending" : "descending") : sortable ? "none" : undefined}
      className={cn(
        "px-4 py-3 text-left text-label font-medium text-ink-muted",
        wrap ? "min-w-48 max-w-xs whitespace-normal" : "whitespace-nowrap",
        className
      )}
    >
      {sortable ? (
        <button
          type="button"
          onClick={() => sort!.toggle(sortKey!, firstDir)}
          className="group inline-flex items-center gap-1 transition-colors hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-tag"
          title={`Sort by ${typeof children === "string" ? children : "this column"}`}
        >
          {children}
          <SortArrow active={active} dir={sort!.dir} />
        </button>
      ) : (
        children
      )}
    </th>
  );
}

function SortArrow({ active, dir }: { active: boolean; dir: SortDir }) {
  if (!active) {
    return (
      <svg viewBox="0 0 10 16" aria-hidden="true" className="h-3 w-2.5 shrink-0 text-border-strong transition-colors group-hover:text-ink-muted">
        <path d="M5 2 L8.5 6 H1.5 Z" fill="currentColor" />
        <path d="M5 14 L8.5 10 H1.5 Z" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 10 16" aria-hidden="true" className="h-3 w-2.5 shrink-0 text-primary">
      {dir === "asc" ? <path d="M5 3 L9 9 H1 Z" fill="currentColor" /> : <path d="M5 13 L9 7 H1 Z" fill="currentColor" />}
    </svg>
  );
}

export function Tbody({ children }: { children: React.ReactNode }) {
  return <tbody className="divide-y divide-divider">{children}</tbody>;
}

export function Tr({ children, className, ...rest }: React.HTMLAttributes<HTMLTableRowElement> & { "data-testid"?: string }) {
  return (
    <tr className={cn("hover:bg-ground transition-colors", className)} {...rest}>
      {children}
    </tr>
  );
}

export function Td({
  children,
  className,
  colSpan,
  wrap,
}: {
  children: React.ReactNode;
  className?: string;
  colSpan?: number;
  wrap?: boolean;
}) {
  return (
    <td
      colSpan={colSpan}
      className={cn(
        "h-[3.4375rem] px-4 py-2 text-ink-secondary",
        wrap ? "min-w-48 max-w-xs whitespace-normal" : "whitespace-nowrap",
        className
      )}
    >
      {children}
    </td>
  );
}


export type TableSort<T> = {
  key: string | null;
  dir: SortDir;
  toggle: (key: string, firstDir?: SortDir) => void;
  apply: (rows: readonly T[]) => T[];
};

export function controlledTableSort<Row, Key extends string>(
  sort: { key: Key; dir: SortDir },
  change: (next: { key: Key; dir: SortDir }) => void,
): TableSort<Row> {
  return {
    ...sort,
    toggle(key, firstDir = "asc") {
      const dir = key === sort.key ? (sort.dir === "asc" ? "desc" : "asc") : firstDir;
      change({ key: key as Key, dir });
    },
    apply: (rows) => [...rows],
  };
}

export function useTableSort<T>({
  key: initialKey = null,
  dir: initialDir = "asc",
  accessors,
}: {
  key?: string | null;
  dir?: SortDir;
  accessors?: Record<string, (row: T) => SortValue>;
} = {}): TableSort<T> {
  const [state, setState] = useState<{ key: string | null; dir: SortDir }>({
    key: initialKey,
    dir: initialDir,
  });

  return {
    key: state.key,
    dir: state.dir,
    toggle: (key, firstDir = "asc") =>
      setState((prev) =>
        prev.key === key
          ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
          : { key, dir: firstDir }
      ),
    apply: (rows) => {
      const key = state.key;
      if (!key) return [...rows];
      const get = accessors?.[key] ?? ((row: T) => (row as Record<string, SortValue>)[key]);
      return sortRows(rows, get, state.dir);
    },
  };
}
