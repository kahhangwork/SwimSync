import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const { generateLink, mint } = vi.hoisted(() => ({
  generateLink: vi.fn(),
  mint: vi.fn(),
}));

function chain(result: unknown): unknown {
  const self: Record<string, unknown> = {};
  for (const m of ["select", "eq", "update"]) self[m] = () => self;
  self.maybeSingle = async () => result;
  self.single = async () => result;
  self.then = (resolve: (v: unknown) => unknown) => resolve(result);
  return self;
}

const adminClient = {
  from: vi.fn((table: string) =>
    chain(table === "tenants" ? { data: { display_name: "Orcas" }, error: null } : { data: null, error: null }),
  ),
  auth: { admin: { generateLink } },
};

vi.mock("@/lib/adminManagementGate", () => ({
  requireArea: vi.fn(async () => ({
    ok: true,
    callerId: "owner",
    tenantId: "tenant-A",
    ownerProfileId: "owner",
    isOwner: true,
    adminClient,
    callerClient: { rpc: vi.fn(async () => ({ data: true, error: null })) },
  })),
}));
vi.mock("@/lib/staffInvitation", () => ({ mintStaffInvitation: mint }));
vi.mock("@/lib/coAdminInviteEmail", () => ({
  sendCoAdminInviteEmail: vi.fn(async () => ({ sent: true })),
}));

import { POST } from "./route";

const req = (body: unknown) =>
  ({
    url: "https://admin.example/api/invite-admin",
    headers: new Headers({ authorization: "Bearer t" }),
    json: async () => body,
  }) as unknown as NextRequest;

beforeEach(() => {
  generateLink.mockResolvedValue({ data: { properties: { action_link: "https://link" } }, error: null });
  mint.mockResolvedValue({ ok: true, nonce: "n1" });
});

describe("invite-admin: the new admin's tenant is the caller's", () => {
  it("a body naming another tenant still invites into the caller's tenant", async () => {
    const mints = mint.mock.calls.length;
    const links = generateLink.mock.calls.length;
    const res = await POST(
      req({ name: "Ada", email: "Ada@Example.com", roleId: "role-1", tenant_id: "tenant-B", tenantId: "tenant-B" }),
    );
    expect(res.status).toBe(200);
    expect(mint.mock.calls[mints][1]).toMatchObject({ tenantId: "tenant-A", role: "tenant_admin", email: "ada@example.com" });
    expect(generateLink.mock.calls[links][0].options.data).toMatchObject({ tenant_id: "tenant-A", invitation_nonce: "n1" });
  });
});
