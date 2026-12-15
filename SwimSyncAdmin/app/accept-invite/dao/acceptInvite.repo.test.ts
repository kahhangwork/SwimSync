import { describe, it, expect, vi } from "vitest";

const h = vi.hoisted(() => ({
  selects: [] as string[],
  tables: [] as string[],
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => {
      h.tables.push(table);
      return {
        select: (cols: string) => {
          h.selects.push(cols);
          return { maybeSingle: async () => ({ data: null, error: null }) };
        },
      };
    },
  },
}));

import { loadBusinessName } from "./acceptInvite.repo";

describe("loadBusinessName — the tenants embed names its foreign key", () => {
  it("embeds tenants through the tenant_id hint, never a bare ambiguous tenants(...)", async () => {
    await loadBusinessName();
    expect(h.tables).toEqual(["profiles"]);
    expect(h.selects).toHaveLength(1);
    expect(h.selects[0]).toMatch(/\btenants!tenant_id\(\s*display_name\s*\)/);
  });
});
