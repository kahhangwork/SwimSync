import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_AREAS, permissionsFromRows } from "@/lib/permissions";

const h = vi.hoisted(() => ({
  pathname: "/dashboard",
  access: {} as { status: string; tenantId: string | null; perms: unknown },
  queries: [] as { table: string; calls: [string, unknown[]][] }[],
  rpcs: [] as [string, unknown][],
  unmarked: vi.fn(),
  noClass: vi.fn(),
  held: null as null | Promise<unknown>,
  claims: 0,
  down: null as null | { message: string },
}));

vi.mock("next/navigation", () => ({ usePathname: () => h.pathname }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => h.access }));
vi.mock("@/lib/unmarkedLessonCount", () => ({ fetchUnmarkedLessonCount: (tenant: string) => h.unmarked(tenant) }));
vi.mock("@/lib/noClassYetCount", () => ({ fetchNoClassYetCount: () => h.noClass() }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => {
      const query = { table, calls: [] as [string, unknown[]][] };
      h.queries.push(query);
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq"]) {
        chain[m] = (...args: unknown[]) => {
          query.calls.push([m, args]);
          return chain;
        };
      }
      const answer = { count: h.down ? null : table === "student_claims" ? h.claims : 0, error: h.down };
      const held = h.held;
      chain.then = (resolve: (v: unknown) => unknown) => (held ?? Promise.resolve()).then(() => answer).then(resolve);
      return chain;
    },
    rpc: (name: string, args: unknown) => {
      h.rpcs.push([name, args]);
      return Promise.resolve({ data: h.down ? null : name === "progress_review_count" ? 6 : [{}, {}], error: h.down });
    },
  },
}));

import { fetchAndAnnounce } from "@/lib/countChanges";
import { NavCountsProvider } from "./NavCountsProvider";
import { SectionTabs } from "./SectionTabs";

const OWNER = permissionsFromRows(ADMIN_AREAS.map((area) => ({ area, level: "edit" })));
const FRONT_DESK = permissionsFromRows([{ area: "operations", level: "edit" }]);

const tree = () => (
  <NavCountsProvider>
    <SectionTabs />
  </NavCountsProvider>
);
const settle = () => act(async () => {});
const asked = () => ({
  invoices: h.rpcs.filter(([name]) => name === "unbilled_sealed_lessons").length,
  progress: h.rpcs.filter(([name]) => name === "progress_review_count").length,
  lessons: h.unmarked.mock.calls.length,
  claims: h.queries.filter((q) => q.table === "student_claims").length,
  students: h.noClass.mock.calls.length,
});

beforeEach(() => {
  Object.assign(h, {
    pathname: "/dashboard",
    access: { status: "ready", tenantId: "t1", perms: OWNER },
    queries: [],
    rpcs: [],
    held: null,
    claims: 0,
    down: null,
  });
  h.unmarked = vi.fn().mockResolvedValue(null);
  h.noClass = vi.fn().mockResolvedValue(null);
});

describe("NavCountsProvider", () => {
  it("fetches each count once per page, and again on every page change", async () => {
    const view = render(tree());
    await settle();
    expect(asked()).toEqual({ invoices: 1, progress: 1, lessons: 1, claims: 1, students: 1 });
    h.pathname = "/invoices";
    view.rerender(tree());
    await settle();
    expect(asked()).toEqual({ invoices: 2, progress: 2, lessons: 2, claims: 2, students: 2 });
  });

  it("shows the No class yet page's own count", async () => {
    h.noClass.mockResolvedValue(3);
    h.pathname = "/unassigned";
    render(tree());
    await settle();
    expect(screen.getByRole("link", { name: /No class yet/ }).textContent).toContain("3");
  });

  it("counts only this business's lessons", async () => {
    render(tree());
    await settle();
    expect(h.unmarked).toHaveBeenCalledWith("t1");
    expect(h.rpcs).toEqual([["unbilled_sealed_lessons", { p_tenant: "t1" }], ["progress_review_count", undefined]]);
  });

  it("asks nothing for an account with no business, or before permissions load", async () => {
    h.access = { status: "ready", tenantId: null, perms: OWNER };
    render(tree());
    await settle();
    h.access = { status: "loading", tenantId: "t1", perms: OWNER };
    render(tree());
    await settle();
    expect(asked()).toEqual({ invoices: 0, progress: 0, lessons: 0, claims: 0, students: 0 });
  });

  it("never asks for a count whose page the role cannot open", async () => {
    h.access = { status: "ready", tenantId: "t1", perms: FRONT_DESK };
    render(tree());
    await settle();
    expect(asked()).toEqual({ invoices: 0, progress: 1, lessons: 1, claims: 1, students: 1 });
  });

  it("drops an answer that arrives after the page changed", async () => {
    let release = () => {};
    h.held = new Promise<void>((r) => (release = r));
    h.claims = 9;
    h.pathname = "/claims";
    const view = render(tree());
    await settle();
    h.held = null;
    h.claims = 1;
    h.pathname = "/students";
    view.rerender(tree());
    await settle();
    release();
    await settle();
    expect(screen.getByTitle(/waiting/).textContent).toBe("1");
  });

  describe("after a save that changes a count", () => {
    const save = (name = "approve_student_claim") =>
      act(async () => { await fetchAndAnnounce(`https://local.test/rest/v1/rpc/${name}`, { method: "POST" }); });
    const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

    beforeEach(() => {
      vi.useFakeTimers();
      vi.stubGlobal("fetch", async () => new Response("null"));
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    it("clears the badge while the admin stays on the page", async () => {
      h.claims = 1;
      h.pathname = "/claims";
      render(tree());
      await wait(0);
      expect(screen.getByTitle(/waiting/).textContent).toBe("1");
      h.claims = 0;
      await save();
      await wait(300);
      expect(screen.queryByTitle(/waiting/)).toBeNull();
    });

    it.each([
      ["/claims", "1"],
      ["/invoices", "2"],
      ["/lessons", "4"],
      ["/unassigned", "3"],
      ["/progress", "6"],
    ])("keeps the last count on %s when the new one cannot be read", async (page, shown) => {
      h.claims = 1;
      h.unmarked.mockResolvedValue(4);
      h.noClass.mockResolvedValue(3);
      h.pathname = page;
      render(tree());
      await wait(0);
      const badge = () => document.querySelector(`a[href="${page}"] [title]`)?.textContent;
      expect(badge()).toBe(shown);
      h.down = { message: "down" };
      h.unmarked.mockResolvedValue(null);
      h.noClass.mockResolvedValue(null);
      await save();
      await wait(300);
      expect(asked().claims).toBe(2);
      expect(badge()).toBe(shown);
    });

    it("asks once for several saves in a row", async () => {
      render(tree());
      await wait(0);
      await save();
      await wait(200);
      await save("set_enrolment_start");
      await wait(299);
      expect(asked()).toEqual({ invoices: 1, progress: 1, lessons: 1, claims: 1, students: 1 });
      await wait(1);
      expect(asked()).toEqual({ invoices: 2, progress: 2, lessons: 2, claims: 2, students: 2 });
    });

    it("asks nothing more once the panel is closed", async () => {
      const view = render(tree());
      await wait(0);
      await save();
      view.unmount();
      await wait(1000);
      await save();
      await wait(1000);
      expect(asked()).toEqual({ invoices: 1, progress: 1, lessons: 1, claims: 1, students: 1 });
    });
  });
});
