import type { SortDir } from "./tableSort";

export type TableQuery<Column extends string, Sort extends string> = {
  filters: Partial<Record<Column, (string | null)[]>>;
  sort: { key: Sort; dir: SortDir };
  offset: number;
  limit: number;
};

export type TablePage<Row> = {
  rows: Row[];
  total: number;
  offset: number;
};

export type TableChoice = {
  value: string | null;
  label: string;
};

export type ServerPage<Row> = TablePage<Row> & {
  scopeTotal: number;
  revision: string;
};

export type SearchQuery<Column extends string, Sort extends string, Field extends string> =
  TableQuery<Column, Sort> & { search: string; searchField: Field };

export function checkServerPage<Row>(page: ServerPage<Row>, offset: number, limit: number) {
  if (!page || !Array.isArray(page.rows) || page.offset !== offset ||
    !Number.isSafeInteger(page.total) || page.total < 0 ||
    !Number.isSafeInteger(page.scopeTotal) || page.scopeTotal < 0 ||
    typeof page.revision !== "string" || !page.revision ||
    page.rows.length !== Math.min(limit, Math.max(0, page.total - offset))) {
    throw new Error("Incomplete table response");
  }
}

export async function completeTable<Row>(
  load: (offset: number, limit: number) => Promise<ServerPage<Row>>,
  identity: (row: Row) => string | null,
  current: () => boolean,
  expected?: Pick<ServerPage<Row>, "total" | "revision">,
): Promise<Row[]> {
  const rows: Row[] = [];
  const seen = new Set<string | null>();
  const limit = 1000;
  let baseline = expected;
  do {
    if (!current()) throw new Error("The selection changed");
    const page = await load(rows.length, limit);
    checkServerPage(page, rows.length, limit);
    baseline ??= page;
    if (!current() || baseline.total !== page.total || baseline.revision !== page.revision) {
      throw new Error("The matching records changed");
    }
    for (const row of page.rows) {
      const id = identity(row);
      if (seen.has(id)) throw new Error("Duplicate entry");
      seen.add(id);
      rows.push(row);
    }
  } while (rows.length < baseline.total);
  return rows;
}
