import type * as Repo from "../dao/childProfile.repo";
import type * as Rpc from "../dao/childProfile.rpc";

export type Call = { fn: string; args: unknown[] };
export const calls: Call[] = [];

type Impl = (...args: any[]) => unknown;

export type InvoiceRow = { parent_id: string; tenant_id: string; net_amount: string };
export type BalanceRow = { parent_id: string; tenant_id: string; credit_balance: string };
export const db: { invoices: InvoiceRow[]; balances: BalanceRow[] } = {
  invoices: [],
  balances: [],
};

export const STUDENT = {
  id: "kid-A",
  full_name: "Anna Tan",
  date_of_birth: null,
  gender: null,
  tenant_id: "tA",
  tenant_levels: null,
  notes: null,
  assignment_status: "assigned",
  is_active: true,
  student_class_enrolments: [],
};

const ok = (data: unknown = null) => async () => ({ data, error: null });

export function outstandingRows(parentId: string, tenantId?: string) {
  return db.invoices
    .filter((i) => i.parent_id === parentId)
    .filter((i) => tenantId === undefined || i.tenant_id === tenantId)
    .map((i) => ({ net_amount: i.net_amount }));
}

export function balancesRecord(parentId: string, tenantId?: string) {
  return {
    parent_tenant_balances: db.balances
      .filter((b) => b.parent_id === parentId)
      .filter((b) => tenantId === undefined || b.tenant_id === tenantId)
      .map((b) => ({ credit_balance: b.credit_balance })),
  };
}

const repoDefaults: { [K in keyof typeof Repo]: Impl } = {
  fetchStudentProfile: ok(STUDENT),
  fetchParentLink: ok({ parent_id: "parent-1" }),
  fetchOutstandingInvoices: async (parentId: string, tenantId?: string) => ({
    data: outstandingRows(parentId, tenantId),
    error: null,
  }),
  fetchParentBalances: async (parentId: string, tenantId?: string) => ({
    data: balancesRecord(parentId, tenantId),
    error: null,
  }),
  fetchGradeScale: ok([]),
  fetchSkillProgress: ok([]),
  fetchPackageOwner: ok(null),
};

export const COVERAGE_ROW = {
  student_id: "kid-A",
  parent_id: "parent-1",
  tenant_id: "tA",
  coverage: "ad_hoc",
  lessons_remaining: null,
};

const rpcDefaults: { [K in keyof typeof Rpc]: Impl } = {
  fetchPackageCoverage: ok([COVERAGE_ROW]),
};

const overrides: Record<string, Impl> = {};

function recorded<D extends Record<string, Impl>>(defaults: D): { [K in keyof D]: jest.Mock } {
  const out = {} as { [K in keyof D]: jest.Mock };
  for (const name of Object.keys(defaults) as (keyof D & string)[]) {
    out[name] = jest.fn((...args: unknown[]) => {
      calls.push({ fn: name, args });
      return (overrides[name] ?? defaults[name])(...args);
    });
  }
  return out;
}

export const repoMock = recorded(repoDefaults);
export const rpcMock = recorded(rpcDefaults);

export function when(name: keyof typeof Repo | keyof typeof Rpc, impl: Impl): void {
  overrides[name] = impl;
}

export const supabaseTripwire = new Proxy(
  {},
  {
    get: (_t, p) => {
      if (p === "__esModule") return false;
      throw new Error(`test reached the real database client (.${String(p)}) — mock the dao seam`);
    },
  }
);

export function resetHarness(): void {
  calls.length = 0;
  db.invoices = [];
  db.balances = [];
  for (const k of Object.keys(overrides)) delete overrides[k];
  for (const m of [...Object.values(repoMock), ...Object.values(rpcMock)]) m.mockClear();
}

export function argsOf(fn: string, log: readonly Call[] = calls): unknown[][] {
  return log.filter((c) => c.fn === fn).map((c) => c.args);
}
