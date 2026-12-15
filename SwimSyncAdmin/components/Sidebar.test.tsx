import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { ADMIN_AREAS } from "@/lib/permissions";

type Query = { table: string; calls: [string, unknown[]][] };

const h = vi.hoisted(() => ({
  tenantId: null as string | null,
  queries: [] as { table: string; calls: [string, unknown[]][] }[],
  rpcs: [] as [string, unknown][],
  unmarked: vi.fn(),
  counts: {} as Record<string, number>,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/students",
  useRouter: () => ({ replace: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({
    status: "ready",
    perms: { levels: Object.fromEntries(ADMIN_AREAS.map((a) => [a, "edit"])) },
  }),
}));

vi.mock("@/lib/unmarkedLessonCount", () => ({
  fetchUnmarkedLessonCount: h.unmarked,
}));

vi.mock("@/lib/supabase", () => {
  function chain(table: string) {
    const q: Query = { table, calls: [] };
    h.queries.push(q);
    const c: Record<string, unknown> = {};
    for (const m of ["select", "eq"]) {
      c[m] = (...args: unknown[]) => {
        q.calls.push([m, args]);
        return c;
      };
    }
    c.single = async () => ({
      data: { full_name: "Ada", tenant_id: h.tenantId },
      error: null,
    });
    c.then = (resolve: (v: unknown) => unknown) =>
      Promise.resolve({ count: h.counts[table] ?? 0, error: null }).then(resolve);
    return c;
  }
  return {
    supabase: {
      auth: {
        getSession: async () => ({
          data: { session: { user: { id: "u1", email: "ada@example.com" } } },
        }),
        signOut: async () => ({}),
      },
      from: (table: string) => chain(table),
      rpc: (name: string, args: unknown) => {
        h.rpcs.push([name, args]);
        return Promise.resolve({ data: [], error: null });
      },
    },
  };
});

import { Sidebar } from "./Sidebar";

async function mount(tenantId: string | null) {
  h.tenantId = tenantId;
  render(<Sidebar />);
  await act(async () => {});
  await act(async () => {});
}

const studentQueries = () => h.queries.filter((q) => q.table === "students");

beforeEach(() => {
  h.queries = [];
  h.rpcs = [];
  h.counts = {};
  h.unmarked.mockResolvedValue(null);
});

describe("Sidebar — the unassigned-students count is one business's", () => {
  it("a business admin's count carries an explicit tenant_id filter, not RLS alone", async () => {
    await mount("t1");
    const qs = studentQueries();
    expect(qs).toHaveLength(1);
    expect(qs[0].calls).toContainEqual(["eq", ["tenant_id", "t1"]]);
    expect(qs[0].calls).toContainEqual(["eq", ["assignment_status", "unassigned"]]);
  });

  it("a platform admin (no business) never issues the students count at all", async () => {
    await mount(null);
    expect(h.queries.some((q) => q.table === "profiles")).toBe(true);
    expect(studentQueries()).toEqual([]);
  });
});

describe("Sidebar — the unmarked-lessons badge", () => {
  it("is never fetched for an account with no business", async () => {
    const before = h.unmarked.mock.calls.length;
    await mount(null);
    expect(h.unmarked.mock.calls.length - before).toBe(0);
  });

  it("is fetched for the business admin's own tenant", async () => {
    const before = h.unmarked.mock.calls.length;
    await mount("t1");
    const fetched = h.unmarked.mock.calls.slice(before);
    expect(fetched.length).toBeGreaterThan(0);
    expect(fetched.every(([t]) => t === "t1")).toBe(true);
  });

  it("an unreadable count (null) renders no badge and never NaN", async () => {
    h.unmarked.mockResolvedValue(null);
    await mount("t1");
    expect(screen.queryByText("NaN")).toBeNull();
    expect(screen.queryByTitle(/still needs? marking/)).toBeNull();
  });

  it("a readable count renders as the badge", async () => {
    h.unmarked.mockResolvedValue(3);
    await mount("t1");
    expect(screen.getAllByTitle(/3 lessons below today still need marking/).length).toBeGreaterThan(0);
  });
});
