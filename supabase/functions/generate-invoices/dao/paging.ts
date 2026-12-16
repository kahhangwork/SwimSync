
import { IN_CHUNK, PAGE } from "../constants.ts";


type PageResult<R> = { data: R[] | null; error: { message: string } | null; count: number | null };
type CountedQuery<R> = {
  gt(column: string, value: string): CountedQuery<R>;
  order(column: string): { limit(count: number): PromiseLike<PageResult<R>> };
};

export async function readPaged<T>(
  build: () => CountedQuery<T>,
  orderKey: string,
  what: string,
  pageSize: number = PAGE
): Promise<T[]> {
  const out: T[] = [];
  let last: string | null = null;
  for (;;) {
    let q = build();
    if (last !== null) q = q.gt(orderKey, last);
    const { data, error, count } = await q.order(orderKey).limit(pageSize);
    if (error) throw new Error(`${what}: ${error.message}`);
    if (count === null || count === undefined) {
      throw new Error(`${what}: no row count returned`);
    }
    const rows = (data ?? []) as Record<string, unknown>[];
    out.push(...(rows as T[]));
    if (rows.length >= count) return out;
    if (rows.length === 0) throw new Error(`${what}: ${count} rows reported but none returned`);
    const key = rows[rows.length - 1][orderKey];
    if (typeof key !== "string") throw new Error(`${what}: page key ${orderKey} not selected`);
    last = key;
  }
}

export async function readAllIn<T>(
  ids: readonly string[],
  build: (chunk: string[]) => CountedQuery<T>,
  what: string
): Promise<T[]> {
  const unique = [...new Set(ids)];
  const out: T[] = [];
  for (let i = 0; i < unique.length; i += IN_CHUNK) {
    const chunk = unique.slice(i, i + IN_CHUNK);
    out.push(...(await readPaged<T>(() => build(chunk), "id", what)));
  }
  return out;
}
