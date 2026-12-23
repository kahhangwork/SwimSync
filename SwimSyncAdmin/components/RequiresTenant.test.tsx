import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_AREAS } from "@/lib/permissions";
import { RequiresTenant } from "./RequiresTenant";

const h = vi.hoisted(() => ({
  profile: null as null | { role: string; tenant_id: string | null; admin_disabled_at: string | null },
  pathname: "/students",
  levels: {} as Record<string, string>,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => h.pathname,
  useRouter: () => ({ replace: vi.fn() }),
}));

vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({
    status: "ready",
    perms: { levels: { ...Object.fromEntries(ADMIN_AREAS.map((a) => [a, "edit"])), ...h.levels } },
  }),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: h.profile, error: null }) }) }),
    }),
  },
}));

async function gate(profile: typeof h.profile) {
  h.profile = profile;
  render(<RequiresTenant><p>PAGE BODY</p></RequiresTenant>);
  await screen.findByText(/PAGE BODY|Not this app|Not this account|Access suspended|Not in your role/);
}

describe("§7.91 — admin-panel entry refuses only a resolved coach or parent", () => {
  beforeEach(() => {
    h.pathname = "/students";
  });

  it.each(["coach", "parent"])("a resolved %s is sent to the app", async (role) => {
    await gate({ role, tenant_id: "t1", admin_disabled_at: null });
    expect(screen.getByText("Not this app")).toBeTruthy();
    expect(screen.queryByText("PAGE BODY")).toBeNull();
  });

  it("a tenant_admin with a business enters — the private coach's shape", async () => {
    await gate({ role: "tenant_admin", tenant_id: "t1", admin_disabled_at: null });
    expect(screen.getByText("PAGE BODY")).toBeTruthy();
  });

  it("an unknown role with a business is never refused as the wrong app", async () => {
    await gate({ role: "front_desk_v2", tenant_id: "t1", admin_disabled_at: null });
    expect(screen.queryByText("Not this app")).toBeNull();
    expect(screen.getByText("PAGE BODY")).toBeTruthy();
  });

  it("a missing profile (error or no row) is never refused as the wrong app", async () => {
    await gate(null);
    expect(screen.queryByText("Not this app")).toBeNull();
  });
});

describe("the View only notice", () => {
  afterEach(() => { h.levels = {}; });
  const notice = async (pathname: string, levels: Record<string, string>) => {
    Object.assign(h, { pathname, levels });
    await gate({ role: "tenant_admin", tenant_id: "t1", admin_disabled_at: null });
    return screen.queryByRole("status")?.textContent;
  };

  it("says so on a page the role can only view", async () => {
    expect(await notice("/classes", { operations: "view", pricing: "view" })).toBe("View only — your role can't change this.");
  });

  it("doesn't deny the pay rates a Wages editor can change on Coaches", async () => {
    expect(await notice("/coaches", { operations: "view" })).toMatch(/can change pay rates here, and nothing else/);
  });

  it("doesn't deny the class prices a Pricing editor can change on Classes", async () => {
    expect(await notice("/classes", { operations: "view" })).toMatch(/can change class prices here, and nothing else/);
  });

  it("doesn't deny the trial prices a Pricing editor can change on Class types", async () => {
    expect(await notice("/settings/class-types", { operations: "view" })).toMatch(/can change trial prices here, and nothing else/);
  });
});
