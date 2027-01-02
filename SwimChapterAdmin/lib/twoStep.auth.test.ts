import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  mfa: {
    getAuthenticatorAssuranceLevel: vi.fn(),
    listFactors: vi.fn(),
    challengeAndVerify: vi.fn(),
    enroll: vi.fn(),
    unenroll: vi.fn(),
  },
  rows: {} as Record<string, unknown>,
}));
vi.mock("./supabase", () => ({
  supabase: {
    auth: { mfa: h.mfa, getSession: async () => ({ data: { session: { user: { id: "me" } } } }) },
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: h.rows[table] ?? null, error: null }) }) }),
    }),
  },
}));

import { enterCode, readTwoStep, startPairing } from "./twoStep.auth";
import { NOT_CHECKED, TRY_LATER, WRONG_CODE } from "./twoStep";

const factor = (id: string, status = "verified") => ({ id, friendly_name: id, status, created_at: "2027-01-01T00:00:00Z" });
const level = (currentLevel: string, nextLevel: string) =>
  h.mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({ data: { currentLevel, nextLevel }, error: null });
const have = (...all: ReturnType<typeof factor>[]) =>
  h.mfa.listFactors.mockResolvedValue({ data: { all, totp: all.filter((f) => f.status === "verified") }, error: null });

beforeEach(() => {
  vi.resetAllMocks();
  h.rows = { profiles: { role: "tenant_admin", tenant_id: "t1" }, tenants: { owner_profile_id: "someone" } };
});

describe("readTwoStep", () => {
  it("asks for a code when this sign-in has not used one", async () => {
    level("aal1", "aal2");
    expect((await readTwoStep()).value).toBe("needs_code");
  });

  it("an owner with one authenticator needs a backup, and with two does not", async () => {
    level("aal2", "aal2");
    h.rows.tenants = { owner_profile_id: "me" };
    have(factor("Main"));
    expect((await readTwoStep()).value).toBe("needs_backup");
    have(factor("Main"), factor("Backup"));
    expect((await readTwoStep()).value).toBe("ok");
  });

  it("a platform admin needs a backup, another admin does not", async () => {
    level("aal2", "aal2");
    have(factor("Main"));
    expect((await readTwoStep()).value).toBe("ok");
    h.rows.profiles = { role: "platform_admin", tenant_id: null };
    expect((await readTwoStep()).value).toBe("needs_backup");
  });

  it("an unreadable school is a failed check, never ok", async () => {
    level("aal2", "aal2");
    have(factor("Main"));
    h.rows.tenants = null;
    expect(await readTwoStep()).toEqual({ value: null, error: NOT_CHECKED });
  });
});

describe("enterCode", () => {
  it("accepts a code from the backup", async () => {
    have(factor("Main"), factor("Backup"));
    h.mfa.challengeAndVerify.mockImplementation(async ({ factorId }) => ({
      error: factorId === "Backup" ? null : { code: "mfa_verification_failed", status: 422 },
    }));
    expect(await enterCode("123456")).toBeNull();
  });

  it("says the code is wrong only after trying each one", async () => {
    have(factor("Main"), factor("Backup"));
    h.mfa.challengeAndVerify.mockResolvedValue({ error: { code: "mfa_verification_failed", status: 422 } });
    expect(await enterCode("123456")).toBe(WRONG_CODE);
    expect(h.mfa.challengeAndVerify).toHaveBeenCalledTimes(2);
  });

  it("stops at a rate limit", async () => {
    have(factor("Main"), factor("Backup"));
    h.mfa.challengeAndVerify.mockResolvedValue({ error: { status: 429 } });
    expect(await enterCode("123456")).toBe(TRY_LATER);
    expect(h.mfa.challengeAndVerify).toHaveBeenCalledTimes(1);
  });
});

it("clears an abandoned setup, and only that, before starting again", async () => {
  have(factor("Main"), factor("Backup", "unverified"));
  h.mfa.unenroll.mockResolvedValue({ error: null });
  h.mfa.enroll.mockResolvedValue({ data: { id: "new", totp: { qr_code: "data:x", secret: "KEY" } }, error: null });
  expect((await startPairing("Backup")).value).toEqual({ id: "new", picture: "data:x", key: "KEY" });
  expect(h.mfa.unenroll.mock.calls).toEqual([[{ factorId: "Backup" }]]);
  expect(h.mfa.enroll).toHaveBeenCalledWith(expect.objectContaining({ friendlyName: "Backup", factorType: "totp" }));
});
