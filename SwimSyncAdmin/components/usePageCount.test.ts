import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { usePageCount } from "./usePageCount";

const loaded = { loading: false, failed: false, capped: false };
const mount = (initialProps: { rows: number } & typeof loaded) =>
  renderHook(({ rows, ...o }: { rows: number } & typeof loaded) => usePageCount(rows, o), { initialProps });

describe("usePageCount", () => {
  it("is unknown until the list has loaded, then zero is a real answer", () => {
    const h = mount({ ...loaded, rows: 0, loading: true });
    expect(h.result.current).toBeUndefined();
    h.rerender({ ...loaded, rows: 0 });
    expect(h.result.current).toBe(0);
  });

  it("keeps the last total while the list reloads", () => {
    const h = mount({ ...loaded, rows: 25 });
    h.rerender({ ...loaded, rows: 0, loading: true });
    expect(h.result.current).toBe(25);
  });

  it("never reports a failed load as zero", () => {
    const h = mount({ ...loaded, rows: 0, failed: true });
    expect(h.result.current).toBeUndefined();
    h.rerender({ ...loaded, rows: 4 });
    expect(h.result.current).toBe(4);
    h.rerender({ ...loaded, rows: 0, failed: true });
    expect(h.result.current).toBeUndefined();
  });

  it("says a cut-off list holds more than it shows", () => {
    expect(mount({ ...loaded, rows: 1000, capped: true }).result.current).toBe("1000+");
  });
});
