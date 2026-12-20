import { beforeEach, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { POST } from "./route";

const { createUser, update, save, mint } = vi.hoisted(() => ({
  createUser: vi.fn(), update: vi.fn(), save: vi.fn(), mint: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
    rpc: async () => ({ data: true }),
  }),
}));
vi.mock("@/lib/staffInvitation", () => ({ mintStaffInvitation: mint }));
vi.mock("@/lib/supabase-admin", () => ({
  createAdminClient: () => ({
    auth: { admin: { createUser } },
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: { role: "tenant_admin", tenant_id: "A" } }) }) }),
      update,
    }),
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mint.mockResolvedValue({ ok: true, nonce: "test" });
  createUser.mockResolvedValue({ data: { user: { id: "coach" } }, error: null });
  update.mockReturnValue({ eq: () => ({ select: () => ({ single: save }) }) });
  save.mockResolvedValue({ error: null });
});

function submit(phone: string) {
  return POST({
    headers: new Headers(),
    json: async () => ({ phone, name: "Test Coach", email: "coach@example.test", password: "test-only" }),
  } as unknown as NextRequest);
}

it("refuses a service number before issuing credentials", async () => {
  expect((await submit("+6518001234567")).status).toBe(400);
  expect(mint).not.toHaveBeenCalled();
  expect(createUser).not.toHaveBeenCalled();
});

it("distinguishes a failed contact write from a failed account creation", async () => {
  save.mockResolvedValueOnce({ error: { code: "23514" } });
  const res = await submit("9123 4567");
  expect(update).toHaveBeenCalledWith({ phone: "+6591234567" });
  expect(await res.json()).toMatchObject({
    accountCreated: true, phoneSaved: false, error: expect.stringMatching(/contact support/i),
  });
  expect(createUser).toHaveBeenCalledTimes(1);
});
