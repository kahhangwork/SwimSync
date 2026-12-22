import { expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ rows: [] as { id: string }[], error: null as { message: string } | null }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => {
      let from = 0, to = 999;
      const chain = {
        select: () => chain,
        eq: () => chain,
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

import { fetchActiveClasses } from "./students.repo";

it("reads every active class beyond the server row limit", async () => {
  db.rows = Array.from({ length: 1001 }, (_, n) => ({ id: `class-${n}` }));
  const rows = await fetchActiveClasses();
  expect(rows).toHaveLength(1001);
});

it("reports a failed class read", async () => {
  db.error = { message: "denied" };
  await expect(fetchActiveClasses()).rejects.toThrow("denied");
});
