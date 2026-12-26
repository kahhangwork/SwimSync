
import { IN_CHUNK, PAGE } from "../constants.ts";


type PageResult<R> = { data: R[] | null; error: { message: string } | null; count: number | null };
type CountedQuery<R> = {
  gt(column: string, value: string): CountedQuery<R>;
  order(column: string): { limit(count: number): PromiseLike<PageResult<R>> };
};

export class BillingReadError extends Error {}

export async function readPaged<T>(
  build: () => CountedQuery<T>, orderKey: string, what: string, pageSize: number = PAGE
): Promise<T[]> {
  try {
    return await pages(build, orderKey, what, pageSize);
  } catch (cause) {
    throw new BillingReadError(what + ": " + (cause instanceof Error ? cause.message : "read failed"), { cause });
  }
}

async function pages<T>(
  build: () => CountedQuery<T>,
  orderKey: string,
  what: string,
  pageSize: number = PAGE
): Promise<T[]> {
  const out: T[] = [];
  let last: string | null = null;
  let total: number | undefined;
  for (;;) {
    let q = build();
    if (last !== null) q = q.gt(orderKey, last);
    const { data, error, count } = await q.order(orderKey).limit(pageSize);
    if (error) throw new Error(`${what}: ${error.message}`);
    if (count === null || count === undefined) {
      throw new Error(`${what}: no row count returned`);
    }
    total ??= count;
    if (!data || !Number.isSafeInteger(count) || data.length > count || count + out.length !== total) {
      throw new Error(what + ": inconsistent row count");
    }
    const rows = data as Record<string, unknown>[];
    for (const row of rows) {
      const key = row[orderKey];
      if (typeof key !== "string" || (last !== null && key <= last)) throw new Error(what + ": invalid page order");
      last = key;
    }
    out.push(...(rows as T[]));
    if (rows.length === count) return out;
    if (rows.length === 0) throw new Error(`${what}: ${count} rows reported but none returned`);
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
