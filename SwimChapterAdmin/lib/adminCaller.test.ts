import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

type Answer = { data: unknown; error: { message: string } | null };
const { state } = vi.hoisted(() => ({
  state: {
    user: { id: "me" } as { id: string } | null,
    profile: null as Record<string, unknown> | null,
    answers: {} as Record<string, Answer>,
    asked: [] as [string, unknown][],
    headers: [] as unknown[],
  },
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: (_url: string, _key: string, options: unknown) => {
    state.headers.push(options);
    return {
      auth: { getUser: async () => ({ data: { user: state.user } }) },
      rpc: async (name: string, args?: unknown) => {
        state.asked.push([name, args]);
        return state.answers[name] ?? { data: null, error: { message: "not expected" } };
      },
    };
  },
}));
vi.mock("@/lib/supabase-admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const c = {
        select: () => c,
        eq: () => c,
        single: async () => ({ data: table === "profiles" ? state.profile : { owner_profile_id: "me" }, error: null }),
      };
      return c;
    },
  }),
}));

import { CODE_FIRST } from "./adminCaller";
import { requireActiveAdmin, requireArea, requireBiller, requireOwner } from "./adminManagementGate";
import { requirePlatformAdmin } from "./platformGate";

const req = { headers: new Headers({ authorization: "Bearer mine" }) } as unknown as NextRequest;
const yes = { data: true, error: null };
const no = { data: false, error: null };
const SCHOOL = { role: "tenant_admin", tenant_id: "school-a", admin_disabled_at: null };
const PLATFORM = { role: "platform_admin", tenant_id: null, admin_disabled_at: null };

const SCHOOL_GATES = [
  ["requireActiveAdmin", () => requireActiveAdmin(req)],
  ["requireOwner", () => requireOwner(req)],
  ["requireArea", () => requireArea(req, "operations", "edit")],
  ["requireBiller", () => requireBiller(req)],
] as const;
const PLATFORM_GATES = [
  ["requirePlatformAdmin", () => requirePlatformAdmin(req, "Platform only")],
  ["requireBiller", () => requireBiller(req)],
] as const;

async function said(gate: () => Promise<{ ok: boolean; response?: Response }>) {
  const r = await gate();
  return r.ok ? "let in" : `${r.response!.status} ${(await r.response!.json()).error}`;
}

beforeEach(() => {
  state.user = { id: "me" };
  state.profile = SCHOOL;
  state.answers = { is_tenant_admin: yes, is_platform_admin: no, has_admin_area: yes, two_step_passed: yes };
  state.asked = [];
  state.headers = [];
});

describe.each(SCHOOL_GATES)("%s, a school admin", (_name, gate) => {
  it("is let in on the database's yes, asked with their own sign-in", async () => {
    expect(await said(gate)).toBe("let in");
    expect(state.asked).toContainEqual(["is_tenant_admin", { p_tenant_id: "school-a" }]);
    expect(JSON.stringify(state.headers)).toContain("Bearer mine");
  });

  it("with only a password is told to enter a code", async () => {
    state.answers = { ...state.answers, is_tenant_admin: no, two_step_passed: no };
    expect(await said(gate)).toBe(`403 ${CODE_FIRST}`);
  });

  it.each([["null", { data: null, error: null }], ["an error", { data: null, error: { message: "x" } }], ["a word", { data: "true", error: null }]])(
    "is refused when the answer is %s",
    async (_label, answer) => {
      state.answers.is_tenant_admin = answer;
      expect(await said(gate)).toBe("403 Forbidden");
    }
  );

  it("is refused while deactivated, signed out or not an admin", async () => {
    state.profile = { ...SCHOOL, admin_disabled_at: "2026-01-01" };
    expect(await said(gate)).toBe("403 Your admin access has been suspended.");
    state.profile = { role: "coach", tenant_id: "school-a", admin_disabled_at: null };
    expect(await said(gate)).toBe("403 Forbidden");
    state.user = null;
    expect(await said(gate)).toBe("401 Unauthorized");
  });
});

describe.each(PLATFORM_GATES)("%s, a platform admin", (name, gate) => {
  beforeEach(() => {
    state.profile = PLATFORM;
    state.answers = { ...state.answers, is_platform_admin: yes, is_tenant_admin: no };
  });

  it("is let in on the database's yes", async () => {
    expect(await said(gate)).toBe("let in");
  });

  it("with only a password is told to enter a code", async () => {
    state.answers = { ...state.answers, is_platform_admin: no, two_step_passed: no };
    expect(await said(gate)).toBe(`403 ${CODE_FIRST}`);
  });

  it("is refused when the answer is an error", async () => {
    state.answers.is_platform_admin = { data: null, error: { message: "x" } };
    expect(await said(gate)).toBe(name === "requireBiller" ? "403 Forbidden" : "403 Platform only");
  });
});
