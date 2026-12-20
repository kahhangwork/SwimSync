import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const { generateLink, mint } = vi.hoisted(() => ({
  generateLink: vi.fn(),
  mint: vi.fn(),
}));

const profileUpdate = vi.fn();

function chain(result: unknown): unknown {
  const self: Record<string, unknown> = {};
  for (const m of ["select", "eq"]) self[m] = () => self;
  self.update = (fields: unknown) => {
    profileUpdate(fields);
    return self;
  };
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
  vi.clearAllMocks();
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

const invitation = { name: "Ada", email: "ada@example.com", roleId: "role-1" };

it("canonicalises a local number before updating the invited profile", async () => {
  const response = await POST(req({ ...invitation, phone: "9123 4567" }));
  expect(response.status).toBe(200);
  expect(profileUpdate).toHaveBeenCalledWith({ phone: "+6591234567" });
  expect(await response.json()).toMatchObject({ phoneSaved: true });
});

it("rejects an invalid phone before creating an invitation", async () => {
  const response = await POST(req({ ...invitation, phone: "964" }));
  expect(response.status).toBe(400);
  expect(mint).not.toHaveBeenCalled();
  expect(generateLink).not.toHaveBeenCalled();
  expect(profileUpdate).not.toHaveBeenCalled();
});

it("reports a refused phone write even when the invitation succeeded", async () => {
  adminClient.from
    .mockReturnValueOnce(chain({ data: null, error: null }))
    .mockReturnValueOnce(chain({ data: { display_name: "Orcas" }, error: null }))
    .mockReturnValueOnce(chain({ data: null, error: { code: "23514" } }));
  const response = await POST(req({ ...invitation, phone: "+61 491 234 567" }));
  expect(profileUpdate).toHaveBeenCalledWith({ phone: "+61491234567" });
  expect(await response.json()).toMatchObject({ success: true, phoneSaved: false });
});
