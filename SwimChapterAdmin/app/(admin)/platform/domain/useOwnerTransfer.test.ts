import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { rpc } = vi.hoisted(() => ({ rpc: { tenantAdmins: vi.fn(), reassignOwner: vi.fn() } }));

vi.mock("../dao/platform.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useOwnerTransfer test reached the real supabase client");
});

import { useOwnerTransfer } from "./useOwnerTransfer";
import type { TenantAdminOption, TenantRow } from "../types";

type AdminsResult = { data: TenantAdminOption[] | null; error: { message: string } | null };

function deferred() {
  let resolve!: (v: AdminsResult) => void;
  const promise = new Promise<AdminsResult>((r) => (resolve = r));
  return { promise, resolve };
}

const ALPHA = { tenant_id: "ta", display_name: "Alpha Swim", admin_email: "a@alpha.test" } as TenantRow;
const BRAVO = { tenant_id: "tb", display_name: "Bravo Swim", admin_email: "b@bravo.test" } as TenantRow;
const admin = (id: string): TenantAdminOption => ({
  profile_id: id,
  email: `${id}@x.test`,
  full_name: id,
  is_owner: false,
  is_disabled: false,
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useOwnerTransfer openOwnerModal", () => {
  it("Alpha's LATE admin list does not land in Bravo's modal", async () => {
    const pending: Record<string, ReturnType<typeof deferred>> = { ta: deferred(), tb: deferred() };
    rpc.tenantAdmins.mockImplementation((id: string) => pending[id].promise);
    const { result } = renderHook(() => useOwnerTransfer(vi.fn(), vi.fn()));

    let openA!: Promise<void>;
    let openB!: Promise<void>;
    act(() => {
      openA = result.current.openOwnerModal(ALPHA);
    });
    act(() => result.current.closeOwnerModal());
    act(() => {
      openB = result.current.openOwnerModal(BRAVO);
    });
    await act(async () => {
      pending.tb.resolve({ data: [admin("bravo-admin")], error: null });
      await openB;
    });
    await act(async () => {
      pending.ta.resolve({ data: [admin("alpha-admin")], error: null });
      await openA;
    });

    expect(result.current.ownerModal?.tenantId).toBe("tb");
    expect(result.current.ownerAdmins.map((a) => a.profile_id)).toEqual(["bravo-admin"]);
    expect(result.current.ownerLoading).toBe(false);
  });
});
