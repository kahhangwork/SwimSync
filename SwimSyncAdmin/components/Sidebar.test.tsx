import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_AREAS, permissionsFromRows, type Permissions } from "@/lib/permissions";

const h = vi.hoisted(() => ({
  pathname: "/lessons",
  access: {} as { tenantId: string | null; perms: Permissions },
  counts: {} as Record<string, number>,
  school: "Bluefin Swim School",
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => h.access }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: "u1", email: "ada@example.com" } } } }),
      signOut: async () => ({}),
    },
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq"]) chain[m] = () => chain;
      chain.single = async () => ({ data: { full_name: "Ada" }, error: null });
      chain.maybeSingle = async () => ({ data: table === "tenants" ? { display_name: h.school } : null, error: null });
      return chain;
    },
  },
}));

import { NavContext } from "./NavContext";
import { Sidebar } from "./Sidebar";
import { SETTINGS_SAVED } from "./settings/useSettingsForm";
import { sectionsFor } from "@/lib/adminNav";
import { readDraft, writeDraft } from "@/lib/settingsDrafts";

const OWNER = permissionsFromRows(ADMIN_AREAS.map((area) => ({ area, level: "edit" })));

const tree = (sections = sectionsFor(h.access.tenantId, h.access.perms)) => (
  <NavContext.Provider value={{ pathname: h.pathname, sections, counts: h.counts }}>
    <Sidebar />
  </NavContext.Provider>
);

async function mount() {
  const view = render(tree());
  await act(async () => {});
  await act(async () => {});
  return view;
}
const menu = () => within(screen.getByRole("navigation", { name: "Main menu" }));

beforeEach(() => {
  Object.assign(h, {
    pathname: "/lessons",
    access: { tenantId: "t1", perms: OWNER },
    counts: {},
    school: "Bluefin Swim School",
  });
});

describe("Sidebar", () => {
  it("forgets unsaved settings when you sign out", async () => {
    writeDraft({ userId: "u1", tenantId: "t1" }, "coach-pay", { day: 6 });
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Sign Out" }));
    await act(async () => {});
    expect(readDraft({ userId: "u1", tenantId: "t1" }, "coach-pay")).toBeNull();
  });

  it("picks up a new school name as soon as Settings saves it", async () => {
    await mount();
    h.school = "Marlin Swim School";
    act(() => void window.dispatchEvent(new Event(SETTINGS_SAVED)));
    await act(async () => {});
    expect(screen.getAllByTestId("menu-school")[0].textContent).toBe("Marlin Swim School");
  });

  it.each([
    ["Help", "https://docs.swimsync.sg/admin/"],
    ["Privacy policy", `${process.env.NEXT_PUBLIC_APP_URL ?? "https://swimsync.sg"}/privacy`],
  ])("opens %s in a new tab, from the full menu and the collapsed one", async (name, href) => {
    await mount();
    const opens = () => {
      const link = screen.getByRole("link", { name });
      expect(link.getAttribute("href")).toBe(href);
      expect(link.getAttribute("target")).toBe("_blank");
    };
    opens();
    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    opens();
  });

  it("shows the eight sections and marks the one holding the open page", async () => {
    await mount();
    const links = menu().getAllByRole("link");
    expect(links.map((a) => a.textContent)).toEqual(
      ["Home", "Schedule", "Students", "Classes", "Billing", "Team", "Reports", "Settings"]
    );
    expect(links.filter((a) => a.hasAttribute("aria-current")).map((a) => a.textContent)).toEqual(["Schedule"]);
  });

  it("carries the school's name, and picks up a new one on the next page", async () => {
    const view = await mount();
    expect(screen.getAllByTestId("menu-school")[0].textContent).toBe("Bluefin Swim School");
    h.school = "Marlin Swim School";
    h.pathname = "/students";
    view.rerender(tree());
    await act(async () => {});
    expect(screen.getAllByTestId("menu-school")[0].textContent).toBe("Marlin Swim School");
  });

  it("opens a section on the first page the role can see, and hides the rest", async () => {
    h.access = { tenantId: "t1", perms: permissionsFromRows([{ area: "wages", level: "view" }]) };
    await mount();
    expect(menu().getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/dashboard", "/wages", "/settings/setup"]);
  });

  it("adds up a section's counts and takes the most serious colour", async () => {
    h.counts = { "/unassigned": 2, "/claims": 1, "/lessons": 3 };
    await mount();
    const students = menu().getByTestId("navsection-students-badge");
    expect(students.textContent).toBe("3");
    expect(students.title).toBe(
      "2 children not yet assigned to a class; 1 parent is waiting — they cannot add that child until you decide"
    );
    expect(students.className).toContain("status-warning");
    expect(menu().getByTestId("navsection-schedule-badge").className).toContain("status-danger");
    expect(menu().queryByTestId("navsection-billing-badge")).toBeNull();
  });

  it("closes the phone menu even when the section's first page is already open", async () => {
    h.pathname = "/calendar";
    await mount();
    fireEvent.click(screen.getByTestId("admin-menu-open"));
    fireEvent.click(within(screen.getByRole("dialog")).getByTestId("navsection-schedule"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("gives the platform admin one link and no school name", async () => {
    h.access = { tenantId: null, perms: permissionsFromRows([]) };
    h.pathname = "/platform";
    await mount();
    expect(menu().getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/platform"]);
    expect(screen.getAllByTestId("menu-school")[0].textContent).toBe("SwimSync");
  });
});
