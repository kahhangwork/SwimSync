import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  mfa: {
    listFactors: vi.fn(),
    challengeAndVerify: vi.fn(),
    enroll: vi.fn(),
    unenroll: vi.fn(),
  },
  rpc: vi.fn(),
  rows: {} as Record<string, unknown>,
}));
vi.mock("./supabase", () => ({
  supabase: {
    rpc: h.rpc,
    auth: { mfa: h.mfa, getSession: async () => ({ data: { session: { user: { id: "me" } } } }) },
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: h.rows[table] ?? null, error: null }) }) }),
    }),
  },
}));

import { enterCode, needsBackup, readTwoStep, startPairing } from "./twoStep.auth";
import { NOT_CHECKED, TRY_LATER, WRONG_CODE } from "./twoStep";

const factor = (id: string, status = "verified") => ({ id, friendly_name: id, status, created_at: "2027-01-01T00:00:00Z" });
const have = (...all: ReturnType<typeof factor>[]) =>
  h.mfa.listFactors.mockResolvedValue({ data: { all, totp: all.filter((f) => f.status === "verified") }, error: null });

beforeEach(() => {
  vi.resetAllMocks();
  h.rows = { profiles: { role: "tenant_admin", tenant_id: "t1" }, tenants: { owner_profile_id: "someone" } };
});

describe("readTwoStep", () => {
  it.each(["ok", "needs_code", "needs_setup", "needs_backup", "signed_out"])("passes on the database's answer: %s", async (answer) => {
    h.rpc.mockResolvedValue({ data: answer, error: null });
    expect(await readTwoStep()).toEqual({ value: answer, error: null });
    expect(h.rpc).toHaveBeenCalledWith("two_step_status");
  });

  it.each([
    ["an error", { data: "ok", error: { message: "x" } }],
    ["nothing", { data: null, error: null }],
    ["a word it doesn't know", { data: "fine", error: null }],
  ])("%s is a failed check, never ok", async (_label, answer) => {
    h.rpc.mockResolvedValue(answer);
    expect(await readTwoStep()).toEqual({ value: null, error: NOT_CHECKED });
  });
});

describe("needsBackup", () => {
  it.each([
    ["the owner", { role: "tenant_admin", tenant_id: "t1" }, "me", true],
    ["another admin", { role: "tenant_admin", tenant_id: "t1" }, "someone", false],
    ["a platform admin", { role: "platform_admin", tenant_id: null }, null, true],
  ])("%s", async (_label, profile, owner, want) => {
    h.rows = { profiles: profile, tenants: { owner_profile_id: owner } };
    expect((await needsBackup()).value).toBe(want);
  });

  it("an unreadable school is a failed check", async () => {
    h.rows.tenants = null;
    expect(await needsBackup()).toEqual({ value: null, error: NOT_CHECKED });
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
