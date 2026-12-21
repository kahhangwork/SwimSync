type RangeResult<Row> = {
  data: Row[] | null;
  error: { message: string } | null;
  count: number | null;
};

export async function readTableRows<Row>(
  load: (from: number, to: number) => PromiseLike<RangeResult<Row>>,
  identity: (row: Row) => string,
): Promise<Row[]> {
  const limit = 1000;
  const rows: Row[] = [];
  const seen = new Set<string>();
  let total: number | undefined;
  do {
    const { data, count, error } = await load(rows.length, rows.length + limit - 1);
    if (error) throw new Error(error.message);
    if (!Array.isArray(data) || count === null || !Number.isSafeInteger(count) || count < 0 ||
      (total !== undefined && count !== total) || data.length !== Math.min(limit, count - rows.length)) {
      throw new Error("Could not load the complete list. Please try again.");
    }
    total = count;
    for (const row of data) {
      const id = identity(row);
      if (!id || seen.has(id)) throw new Error("The list changed. Please try again.");
      seen.add(id);
      rows.push(row);
    }
  } while (rows.length < total);
  if (total > limit) {
    for (let from = 0; from < total; from += limit) {
      const { data, count, error } = await load(from, from + limit - 1);
      if (error) throw new Error(error.message);
      if (count !== total || !Array.isArray(data) ||
        JSON.stringify(data) !== JSON.stringify(rows.slice(from, from + limit))) {
        throw new Error("The list changed. Please try again.");
      }
    }
  }
  return rows;
}
