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
