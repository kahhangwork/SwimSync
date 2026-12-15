import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { navFor } from "@/lib/adminNav";

const repo = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  loadProfileRole: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("../dao/login.repo", () => repo);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: reached the real supabase client");
});

import { useLogin } from "./useLogin";

afterEach(() => vi.clearAllMocks());

async function landFor(profile: { role: string; tenant_id: string | null }) {
  repo.signInWithPassword.mockResolvedValue({
    data: { session: { user: { id: "u1" } } },
    error: null,
  });
  repo.loadProfileRole.mockResolvedValue({ data: profile, error: null });
  const push = vi.fn();
  const { result } = renderHook(() => useLogin());
  await act(() =>
    result.current.handleLogin({ preventDefault() {} } as React.FormEvent, push)
  );
  expect(push).toHaveBeenCalledTimes(1);
  return push.mock.calls[0][0] as string;
}

describe("useLogin — the landing page comes from tenant_id, the same fact the sidebar uses", () => {
  it("a platform admin with no business lands on /platform", async () => {
    expect(await landFor({ role: "platform_admin", tenant_id: null })).toBe("/platform");
  });

  it("a business admin lands on /dashboard", async () => {
    expect(await landFor({ role: "tenant_admin", tenant_id: "t1" })).toBe("/dashboard");
  });

  it("lands on a page the account's own nav contains, even when role and tenant_id disagree", async () => {
    for (const profile of [
      { role: "tenant_admin", tenant_id: null },
      { role: "platform_admin", tenant_id: "t1" },
      { role: "tenant_admin", tenant_id: "" },
    ]) {
      const href = await landFor(profile);
      expect(navFor(profile.tenant_id).map((n) => n.href)).toContain(href);
    }
  });
});
