import { afterEach, describe, expect, it, vi } from "vitest";
import { exportCompleteCsv, type CsvColumn } from "./csv";
import type { ServerPage } from "./tableQuery";

type Row = { id: string; label: string };
const columns: CsvColumn<Row>[] = [
  { header: "ID", value: (row) => row.id },
  { header: "Label", value: (row) => row.label },
];

function source(total: number) {
  const expected = { total, revision: "original" };
  const rows = Array.from({ length: total }, (_, index) => ({
    id: String(total - index),
    label: '=É, "A"',
  }));
  function page(offset: number, limit: number): ServerPage<Row> {
    return { ...expected, offset, scopeTotal: total + 10, rows: rows.slice(offset, offset + limit) };
  }
  return { expected, page };
}

function browser() {
  const file = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:export");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  return { file, click };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("exportCompleteCsv", () => {
  it.each([999, 1000, 1001, 2000, 2001])("downloads all %i ordered rows once", async (total) => {
    const { file, click } = browser();
    const { expected, page } = source(total);
    const load = vi.fn(async (offset: number, limit: number) => {
      expect(file).not.toHaveBeenCalled();
      return page(offset, limit);
    });

    await exportCompleteCsv("notes.csv", columns, load, expected, () => true);

    expect(load.mock.calls).toEqual(
      Array.from({ length: Math.ceil(total / 1000) }, (_, index) => [index * 1000, 1000]),
    );
    expect(file).toHaveBeenCalledOnce();
    expect(click).toHaveBeenCalledOnce();
    expect(click.mock.contexts[0]).toMatchObject({ download: "notes.csv", href: "blob:export" });
    const blob = file.mock.calls[0][0] as Blob;
    expect(blob.type).toContain("text/csv");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const lines = Array.from({ length: total }, (_, index) => `${total - index},"'=É, ""A"""`);
    expect(new TextDecoder().decode(bytes)).toBe(["ID,Label", ...lines].join("\r\n"));
  });

  it("rejects a first batch newer than the displayed selection", async () => {
    const { file, click } = browser();
    const { expected, page } = source(1);
    const load = vi.fn(async () => ({ ...page(0, 1000), revision: "newer" }));
    await expect(exportCompleteCsv("notes.csv", columns, load, expected, () => true)).rejects.toThrow();
    expect(load).toHaveBeenCalledOnce();
    expect(file).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
  });

  const failures: [string, (batch: ServerPage<Row>) => void][] = [
    ["wrong offset", (batch) => { batch.offset = 0; }],
    ["changed total", (batch) => { batch.total++; }],
    ["changed revision", (batch) => { batch.revision = "changed"; }],
    ["short batch", (batch) => { batch.rows.pop(); }],
    ["empty batch", (batch) => { batch.rows = []; }],
    ["missing identity", (batch) => { batch.rows[0].id = ""; }],
    ["extra row", (batch) => { batch.rows.push({ id: "extra", label: "" }); }],
    ["duplicate within batch", (batch) => { batch.rows[1] = batch.rows[0]; }],
    ["duplicate across batches", (batch) => { batch.rows[0].id = "3"; }],
    ["fetch failed", () => { throw new Error("Access denied"); }],
  ];

  it.each(failures)("rejects without a file on second batch error %s", async (_, change) => {
    const { file, click } = browser();
    const { expected, page } = source(1002);
    const load = vi.fn(async (offset: number, limit: number) => {
      const batch = page(offset, limit);
      if (offset === 1000) change(batch);
      return batch;
    });

    await expect(exportCompleteCsv("notes.csv", columns, load, expected, () => true)).rejects.toThrow();
    expect(load.mock.calls.map(([offset]) => offset)).toEqual([0, 1000]);
    expect(file).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
  });

  it.each([false, true])("rejects stale access with initial access %s", async (initial) => {
    const { file, click } = browser();
    const { expected, page } = source(1);
    let current = initial;
    const load = vi.fn(async (offset: number, limit: number) => {
      current = false;
      return page(offset, limit);
    });

    await expect(exportCompleteCsv("notes.csv", columns, load, expected, () => current)).rejects.toThrow();
    expect(load).toHaveBeenCalledTimes(initial ? 1 : 0);
    expect(file).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
  });
});
