import type * as Repo from "../dao/markAttendance.repo";
import type * as Rpc from "../dao/markAttendance.rpc";
import type * as Children from "../dao/children.repo";
import type { buildAttendanceRows } from "@/lib/attendancePayload";
import type { AttState, StudentRow } from "../types";

export type Call = { fn: string; args: unknown[] };
export const calls: Call[] = [];

type Impl = (...args: any[]) => unknown;

const ok = (data: unknown = null) => async () => ({ data, error: null });

const repoDefaults: { [K in keyof typeof Repo]: Impl } = {
  loadClass: ok(null),
  loadMyCoach: ok({ id: "coach-1" }),
  loadSession: ok(null),
  loadMyRosterRow: ok(null),
  loadAttendance: ok([]),
  loadTrialBookings: ok([]),
  loadMakeupBookings: ok([]),
  loadNotices: ok([]),
  loadCoachRecord: ok({ id: "coach-1" }),
  loadSessionId: ok(null),
  createSession: ok({ id: "sess-new" }),
  upsertAttendance: async () => ({ error: null }),
  deleteAbsences: async () => ({ error: null }),
  upsertAbsences: async () => ({ error: null }),
  insertAuditLog: async () => ({ error: null }),
};

const rpcDefaults: { [K in keyof typeof Rpc]: Impl } = {
  isActiveClassShadow: ok(false),
  sessionShadowCoaches: ok([]),
  fetchFloor: async () => null,
  isMainOnSession: async () => true,
  notifyCreditNotes: async () => undefined,
};

const childrenDefaults: { [K in keyof typeof Children]: Impl } = {
  fetchChildDetails: ok([]),
  fetchChild: ok(null),
  fetchChildClasses: ok([]),
  fetchLastMarks: ok([]),
  fetchGradeScale: ok([]),
  fetchSkillProgress: ok([]),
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
export const childrenMock = recorded(childrenDefaults);

export function when(
  name: keyof typeof Repo | keyof typeof Rpc | keyof typeof Children,
  impl: Impl
): void {
  overrides[name] = impl;
}

type SentRow = ReturnType<typeof buildAttendanceRows>[number];

export function refusalFor(
  rows: SentRow[],
  now: { marks: Record<string, string>; notices: Record<string, string>; cancelled?: string[]; nameOf?: (id: string) => string }
): { code: string; message: string; details?: string } | null {
  for (const { student_id: id, status, screen_saw } of rows) {
    const saved = now.marks[id] ?? null;
    if (saved === null && now.cancelled?.includes(id)) {
      return { code: "TR003", message: `${now.nameOf?.(id) ?? id}: this booking was cancelled.` };
    }
    if (saved === null && "notice" in screen_saw && (now.notices[id] ?? null) !== screen_saw.notice) {
      return { code: "AN001", message: `database: message about ${now.nameOf?.(id) ?? id}.`, details: id };
    }
    if (saved === null && screen_saw.status !== null) {
      return { code: "AN002", message: `database: mark for ${id} removed`, details: id };
    }
    if (saved !== null && saved !== screen_saw.status && saved !== status) {
      return { code: "AN002", message: `database: mark for ${id}`, details: id };
    }
  }
  return null;
}

export const showToast = jest.fn((...args: unknown[]) => {
  calls.push({ fn: "showToast", args });
});
export const store = { session: { id: "profile-1" }, showToast };

export const leaveScreen = jest.fn(() => {
  calls.push({ fn: "leaveScreen", args: [] });
});

export type ConfirmRecord = { title: string; message: string; onConfirm: () => void; label?: string };
export const confirms: ConfirmRecord[] = [];
export function confirmAction(title: string, message: string, onConfirm: () => void, label?: string) {
  calls.push({ fn: "confirmAction", args: [title, message] });
  confirms.push({ title, message, onConfirm, label });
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
  confirms.length = 0;
  for (const k of Object.keys(overrides)) delete overrides[k];
  for (const m of [...Object.values(repoMock), ...Object.values(rpcMock), ...Object.values(childrenMock)]) m.mockClear();
  showToast.mockClear();
  leaveScreen.mockClear();
}

const WRITES = [
  "createSession",
  "upsertAttendance",
  "upsertAbsences",
  "deleteAbsences",
  "insertAuditLog",
  "notifyCreditNotes",
  "leaveScreen",
];

export const writesIn = (log: readonly Call[] = calls) =>
  log.map((c) => c.fn).filter((fn) => WRITES.includes(fn));

export function expectNoWrites(log: readonly Call[] = calls): void {
  if (!log.some((c) => c.fn === "showToast")) {
    throw new Error("expectNoWrites: no toast in the log — the guard was never reached");
  }
  expect(writesIn(log)).toEqual([]);
}

export function expectIdNeverSent(id: string, log: readonly Call[] = calls): void {
  for (const c of log) expect(`${c.fn}(${JSON.stringify(c.args)})`).not.toContain(id);
}

export function firstIndex(fn: string, log: readonly Call[] = calls): number {
  const i = log.findIndex((c) => c.fn === fn);
  if (i < 0) throw new Error(`firstIndex: ${fn} was never called`);
  return i;
}

export function calledFns(log: readonly Call[] = calls): string[] {
  return log.map((c) => c.fn);
}

export function toasts(log: readonly Call[] = calls): unknown[][] {
  return log.filter((c) => c.fn === "showToast").map((c) => c.args);
}

export function deferred<T = unknown>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

export function student(id: string, full_name: string, extra: Partial<StudentRow> = {}): StudentRow {
  return { id, full_name, ...extra };
}

export function att(top: AttState["top"], sub: string | null = null): AttState {
  return { top, sub };
}
