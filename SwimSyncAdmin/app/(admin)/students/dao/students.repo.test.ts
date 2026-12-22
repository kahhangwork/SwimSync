import { beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ filters: [] as unknown[], rows: [] as { id: string }[], error: null as { message: string } | null }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => {
      let from = 0, to = 999;
      const chain = {
        select: () => chain,
        eq: (...args: unknown[]) => { db.filters.push(args); return chain; },
        order: () => chain,
        range: (start: number, end: number) => { from = start; to = end; return chain; },
        then: (resolve: (value: unknown) => void) => resolve(db.error
          ? { data: null, count: null, error: db.error }
          : { data: db.rows.slice(from, Math.min(to, from + 999) + 1), count: db.rows.length, error: null }),
      };
      return chain;
    },
  },
}));

import { fetchActiveClasses, fetchClassColours } from "./students.repo";

beforeEach(() => {
  db.filters = [];
  db.error = null;
  db.rows = Array.from({ length: 1001 }, (_, n) => ({ id: `class-${n}` }));
});

it("reads every active class beyond the server row limit", async () => {
  const rows = await fetchActiveClasses();
  expect(rows).toHaveLength(1001);
});

it("reads the colour of every class, retired too", async () => {
  expect(await fetchClassColours()).toHaveLength(1001);
  expect(db.filters).toEqual([]);
});

it("reports a failed class read", async () => {
  db.error = { message: "denied" };
  await expect(fetchActiveClasses()).rejects.toThrow("denied");
  await expect(fetchClassColours()).rejects.toThrow("denied");
});
