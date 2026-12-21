import { beforeEach, expect, it, vi } from "vitest";
import { loadMemberships, loadReferrals, loadRewards } from "./referrals.repo";

type Query = {
  table: string; exact: boolean; filters: Record<string, string>; order: [string, boolean][]; from: number; to: number;
};
type Response = { data: unknown[] | null; count: number | null; error?: { message: string } };
let requests: Query[];
let read: (q: Query) => Response;

function from(table: string) {
  const q: Query = { table, exact: false, filters: {}, order: [], from: 0, to: 999 };
  requests.push(q);
  const chain = {
    select(_fields: string, opts?: { count: string }) { q.exact = opts?.count === "exact"; return chain; },
    eq(key: string, value: string) { q.filters[key] = value; return chain; },
    order(key: string, opts?: { ascending: boolean }) { q.order.push([key, opts?.ascending ?? true]); return chain; },
    range(start: number, end: number) { q.from = start; q.to = end; return chain; },
    then(resolve: (result: Response) => void) { resolve(read(q)); },
  };
  return chain;
}

vi.mock("@/lib/supabase", () => ({ supabase: { from: (table: string) => from(table) } }));

const id = (n: number) => "169b0000-0000-0000-0000-" + String(n).padStart(12, "0");
const tenant = id(1);
const stamp = "2028-02-29T23:59:59.999999+08:00";
const member = { id: id(2), parent_id: id(3), referral_code: null, referral_code_disabled_at: null, parents: null };
const referral = { id: id(4), referrer_parent_id: id(3), referee_parent_id: id(5),
  created_at: stamp, converted_at: null, status: "pending", void_reason: null };
const reward = { id: id(6), parent_id: id(3), kind: "manual", status: "reserved",
  earned_at: stamp, expires_at: null, void_reason: null };

beforeEach(() => {
  requests = [];
  read = () => ({ data: [], count: 0 });
});

const sources = [
  ["parent_tenants", loadMemberships, member, null],
  ["referrals", loadReferrals, referral, "created_at"],
  ["referral_rewards", loadRewards, reward, "earned_at"],
] as const;

it.each(sources)("scopes and verifies all 1001 %s rows with deterministic ties", async (table, load, row, date) => {
  const rows = Array.from({ length: 1001 }, (_, n) => ({
    ...row, id: id(n + 10), ...(table === "parent_tenants" && { parent_id: id(n + 2000) }),
  }));
  read = q => ({ data: rows.slice(q.from, q.to + 1), count: rows.length });
  const result = await load(tenant);
  expect(result.error).toBeNull();
  expect(result.data?.map(r => r.id)).toEqual(rows.map(r => r.id));
  expect(requests).toEqual([0, 1000, 0, 1000].map(from => ({
    table, exact: true, filters: { tenant_id: tenant }, from, to: from + 999,
    order: date ? [[date, false], ["id", true]] : [["id", true]],
  })));
});

it.each(sources)("rejects partial, duplicate or failed %s reads", async (_, load, row) => {
  for (const response of [
    { data: [row], count: 2 }, { data: [row, row], count: 2 }, { data: null, count: 0 },
    { data: [row], count: null }, { data: [row], count: 1, error: { message: "" } },
  ]) {
    read = () => response;
    const result = await load(tenant);
    expect(result.error?.message).toBeTruthy();
    expect(result.data).toBeNull();
  }
});

it("retains memberships when RLS hides names", async () => {
  const rows = [null, { profiles: null }, [{ profiles: [{ full_name: "Sample" }] }]].map((parents, n) => ({
    ...member, id: id(n + 20), parent_id: id(n + 30), parents,
  }));
  read = () => ({ data: rows, count: rows.length });
  expect(await loadMemberships(tenant)).toEqual({ data: rows, error: null });
});

it.each([
  [loadMemberships, { ...member, parent_id: null }],
  [loadMemberships, { ...member, referral_code: 5 }],
  [loadMemberships, { ...member, referral_code_disabled_at: "bad" }],
  [loadMemberships, { ...member, parents: { profiles: { full_name: false } } }],
  [loadReferrals, { ...referral, id: "bad" }],
  [loadReferrals, { ...referral, referrer_parent_id: "bad" }],
  [loadReferrals, { ...referral, referee_parent_id: "bad" }],
  [loadReferrals, { ...referral, status: "active" }],
  [loadReferrals, { ...referral, created_at: "2026-02-29T12:00:00Z" }],
  [loadReferrals, { ...referral, converted_at: "2026-01-15" }],
  [loadRewards, { ...reward, kind: "other" }],
  [loadRewards, { ...reward, status: "converted" }],
  [loadRewards, { ...reward, earned_at: "2026-02-28T12:00:00" }],
  [loadRewards, { ...reward, expires_at: "2026-04-31T12:00:00Z" }],
  [loadRewards, { ...reward, void_reason: false }],
] as const)("rejects malformed %s data %j", async (load, row) => {
  read = () => ({ data: [row], count: 1 });
  const result = await load(tenant);
  expect(result.error?.message).toBeTruthy();
  expect(result.data).toBeNull();
});

it("discards rewards after a failed second page", async () => {
  const rows = Array.from({ length: 1000 }, (_, n) => ({ ...reward, id: id(n + 10) }));
  read = q => q.from ? { data: null, count: null, error: { message: "Denied" } } : { data: rows, count: 1001 };
  expect(await loadRewards(tenant)).toEqual({ data: null, error: { message: "Denied" } });
});
