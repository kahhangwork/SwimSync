import { act, cleanup, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_AREAS, permissionsFromRows } from "@/lib/permissions";

const h = vi.hoisted(() => ({
  pathname: "/calendar",
  access: {} as { status: string; tenantId: string | null; perms: unknown },
  unmarked: vi.fn(),
}));

vi.mock("next/navigation", () => ({ usePathname: () => h.pathname }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => h.access }));
vi.mock("@/lib/unmarkedLessonCount", () => ({ fetchUnmarkedLessonCount: (tenant: string) => h.unmarked(tenant) }));
vi.mock("@/lib/supabase", () => {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "eq"]) chain[m] = () => chain;
  chain.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ count: 0 }).then(resolve);
  return { supabase: { from: () => chain, rpc: async () => ({ data: [] }) } };
});

import { NavCountsProvider } from "./NavCountsProvider";
import { PageHeader } from "./PageHeader";

const role = (...areas: string[]) => permissionsFromRows(areas.map((area) => ({ area, level: "view" })));

async function open(pathname: string, perms = role(...ADMIN_AREAS), tenantId: string | null = "t1") {
  h.pathname = pathname;
  h.access = { status: "ready", tenantId, perms };
  render(
    <NavCountsProvider>
      <PageHeader title="Page" action={<button>New</button>} />
    </NavCountsProvider>
  );
  await act(async () => {});
  return screen.queryByTestId("section-tabs");
}

const names = (tabs: HTMLElement | null) => within(tabs!).getAllByRole("link").map((a) => a.childNodes[0].textContent);

beforeEach(() => {
  h.unmarked = vi.fn().mockResolvedValue(null);
});

describe("SectionTabs", () => {
  it("lists the section's pages and marks the open one", async () => {
    const tabs = await open("/lessons");
    expect(names(tabs)).toEqual(["Calendar", "Lessons to mark", "Make-ups", "Substitutes", "Holidays"]);
    const current = within(tabs!).getAllByRole("link").filter((a) => a.getAttribute("aria-current") === "page");
    expect(current.map((a) => a.getAttribute("href"))).toEqual(["/lessons"]);
  });

  it("stays off a page inside a tab, where a press would drop unsaved marks", async () => {
    expect(await open("/lessons/class-1/2026-12-22")).toBeNull();
    expect(await open("/assessment/class-1")).toBeNull();
  });

  it("centres the open tab on a narrow screen", async () => {
    const wide = { offsetLeft: 500, offsetWidth: 100, clientWidth: 360 };
    const spies = Object.entries(wide).map(([name, px]) =>
      vi.spyOn(name === "clientWidth" ? Element.prototype : HTMLElement.prototype, name as "clientWidth", "get").mockReturnValue(px)
    );
    const tabs = await open("/claims");
    spies.forEach((s) => s.mockRestore());
    expect(tabs!.scrollLeft).toBe(370);
  });

  it("sits under the title bar and above the page's buttons", async () => {
    const tabs = (await open("/classes"))!;
    const after = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(after(screen.getByTestId("title-bar"), tabs)).toBe(true);
    expect(after(tabs, screen.getByTestId("title-links"))).toBe(true);
  });

  it("leaves out a page the role cannot open", async () => {
    expect(names(await open("/invoices", role("billing"))).filter(Boolean)).toEqual(["Overview", "Monthly invoices"]);
  });

  it("shows Monthly invoices as the open tab on Credit notes, which has no tab of its own", async () => {
    const tabs = await open("/credit-notes");
    expect(names(tabs)).not.toContain("Credit notes");
    const current = within(tabs!).getAllByRole("link").filter((a) => a.getAttribute("aria-current") === "page");
    expect(current.map((a) => a.getAttribute("href"))).toEqual(["/invoices"]);
  });

  it("links to the settings behind the page, for a role that can open them", async () => {
    const link = () => screen.queryByRole("link", { name: "Coach pay rules" });
    await open("/wages");
    expect(link()!.getAttribute("href")).toBe("/settings/coach-pay");
    cleanup();
    await open("/referrals", role("packages"));
    expect(screen.getByRole("link", { name: "Referral programme" })).toBeTruthy();
    cleanup();
    await open("/assessment", role("wages"));
    expect(screen.queryByRole("link", { name: "Levels and grades" })).toBeNull();
  });

  it("leaves Settings to its own side list", async () => {
    expect(await open("/levels")).toBeNull();
  });

  it("shows no row for a section with one page, or for the platform admin", async () => {
    expect(await open("/dashboard")).toBeNull();
    expect(await open("/coaches", role("operations"))).toBeNull();
    expect(await open("/platform", role(), null)).toBeNull();
  });

  it("shows nothing until the role is known", async () => {
    h.pathname = "/calendar";
    h.access = { status: "loading", tenantId: "t1", perms: role(...ADMIN_AREAS) };
    render(<NavCountsProvider><PageHeader title="Page" /></NavCountsProvider>);
    await act(async () => {});
    expect(screen.queryByTestId("section-tabs")).toBeNull();
  });

  it("carries the count on its own tab", async () => {
    h.unmarked.mockResolvedValue(3);
    const tabs = await open("/calendar");
    const badge = within(tabs!).getByTitle("3 lessons below today still need marking");
    expect(badge.closest("a")!.getAttribute("href")).toBe("/lessons");
  });
});
