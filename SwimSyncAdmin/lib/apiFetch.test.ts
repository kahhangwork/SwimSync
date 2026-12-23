import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import type React from "react";

const { rows } = vi.hoisted(() => ({ rows: async () => ({ data: [], error: null }) }));
vi.mock("@/lib/supabase", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) } },
}));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ perms: { levels: {} }, isOwner: true }),
}));
vi.mock("@/app/(admin)/admins/dao/admins.repo", () => ({
  getUser: async () => ({ data: { user: { id: "me" } } }),
  loadProfiles: rows, loadTenants: rows, loadCoaches: rows, loadRoles: rows, loadRolePermissions: rows,
}));
vi.mock("@/app/(admin)/admins/dao/admins.rpc", () => ({ removeAdminRole: vi.fn() }));
vi.mock("@/app/(admin)/coaches/dao/coaches.repo", () => ({
  fetchCoachPage: async () => ({ rows: [], total: 0, scopeTotal: 0, offset: 0, revision: "a".repeat(64) }),
  fetchCoachChoices: vi.fn(),
  loadSessionCoaches: rows,
}));

import { CONNECTION_LOST } from "./apiFetch";
import { useAdmins } from "@/app/(admin)/admins/domain/useAdmins";
import { useCoaches } from "@/app/(admin)/coaches/domain/useCoaches";
import { useProvisioning } from "@/app/(admin)/platform/domain/useProvisioning";
import { useInvite } from "@/app/(admin)/students/domain/useInvite";
import { useGenerate } from "@/app/(admin)/invoices/domain/useGenerate";
import { useBillingMonths } from "@/app/(admin)/invoices/domain/useBillingMonths";
import type { StudentRow } from "@/app/(admin)/students/types";
import { createCoach } from "@/app/(admin)/coaches/dao/coaches.api";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
});
afterEach(() => vi.unstubAllGlobals());

describe("a lost connection frees the button and says so", () => {
  it("inviting an admin", async () => {
    const { result } = renderHook(() => useAdmins());
    await act(async () => {
      result.current.setName("Ana");
      result.current.setEmail("ana@example.com");
    });
    await act(async () => { await result.current.handleInvite(); });
    expect([result.current.inviting, result.current.inviteError]).toEqual([false, CONNECTION_LOST]);
  });

  it("disabling a coach", async () => {
    const { result } = renderHook(() => useCoaches());
    await act(async () => {
      result.current.openDisable({ id: "c1", name: "Cy", class_titles: [] } as unknown as Parameters<typeof result.current.openDisable>[0]);
    });
    await act(async () => { await result.current.handleDisable(); });
    expect([result.current.actionBusy, result.current.actionError]).toEqual([false, CONNECTION_LOST]);
  });

  it("creating a business", async () => {
    const { result } = renderHook(() => useProvisioning(async () => {}, () => {}));
    act(() =>
      result.current.setNewBiz({
        businessName: "Biz", adminName: "Ana", adminEmail: "ana@example.com", adminEmailConfirm: "ana@example.com", isCoach: false,
      })
    );
    await act(async () => { await result.current.provisionTenant({ preventDefault: () => {} } as React.FormEvent); });
    expect([result.current.creating, result.current.newBizError]).toEqual([false, CONNECTION_LOST]);
  });

  it("inviting a parent", async () => {
    const { result } = renderHook(() => useInvite(async () => {}));
    act(() => result.current.open({ id: "s1" } as StudentRow));
    await act(async () => { await result.current.handleInviteParent(); });
    expect([result.current.inviteBusy, result.current.inviteResult]).toEqual([false, `Error: ${CONNECTION_LOST}`]);
  });

  it("generating a month", async () => {
    const { result } = renderHook(() => useGenerate({ tenantId: "t1", setUnclaimed: () => {}, setUnpriced: () => {}, afterGenerate: async () => {} }));
    await act(async () => { await result.current.handleGenerate(); });
    expect([result.current.generating, result.current.genResult]).toEqual([false, `Error: ${CONNECTION_LOST}`]);
  });

  it("resending an invoice email", async () => {
    const { result } = renderHook(() => useBillingMonths());
    await act(async () => { await result.current.resendInvoice("i1"); });
    expect([result.current.resendingInvoice.size, result.current.resendInvoiceError.i1]).toEqual([0, CONNECTION_LOST]);
  });
});

it("an error page that is not JSON is a failure, not a crash", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>502</html>", { status: 502 })));
  await expect(createCoach({ name: "a", email: "b", phone: "", password: "c" })).resolves.toEqual({ ok: false, status: 502, json: {} });
});

it("a success whose answer is cut off half way is a lost connection, not a blank success", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response('{"invoices_cre', { status: 200 })));
  const { result } = renderHook(() => useGenerate({ tenantId: "t1", setUnclaimed: () => {}, setUnpriced: () => {}, afterGenerate: async () => {} }));
  await act(async () => { await result.current.handleGenerate(); });
  expect(result.current.genResult).toBe(`Error: ${CONNECTION_LOST}`);
});
