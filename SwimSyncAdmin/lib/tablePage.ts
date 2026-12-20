import type { TableQuery } from "./tableQuery";

export function changeCriteria<Q extends TableQuery<string, string>>(
  query: Q,
  patch: Partial<Omit<Q, "offset">>,
): Q {
  return { ...query, ...patch, offset: 0 };
}

export function validatePage(offset: number, limit: number) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000) {
    throw new RangeError("Limit must be an integer from 1 to 1000");
  }
  if (!Number.isSafeInteger(offset) || offset < 0 || offset % limit !== 0 || !Number.isSafeInteger(offset + limit)) {
    throw new RangeError("Invalid page offset");
  }
}

export function pageRange(query: { offset: number; limit: number }, total: number) {
  const { offset, limit } = query;
  validatePage(offset, limit);
  if (!Number.isSafeInteger(total) || total < 0) {
    throw new RangeError("Total must be a safe nonnegative integer");
  }
  if (total === 0) return { offset: 0, from: 0, to: 0, total };

  const last = total - 1;
  const start = Math.min(offset, last - (last % limit));
  return {
    offset: start,
    from: start + 1,
    to: start + Math.min(limit, total - start),
    total,
  };
}
