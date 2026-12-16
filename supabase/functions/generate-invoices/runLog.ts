
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database, Json } from "../_shared/database.overrides.ts";
import { insertRunRows } from "./dao/runLog.repo.ts";
import { EARLY_RETURN_KIND, type EarlyReturnStatus, type GenerateOptions, type GenerateResult } from "./types.ts";

export const NON_ATTEMPT_STATUSES: ReadonlySet<string> = new Set(
  (Object.keys(EARLY_RETURN_KIND) as EarlyReturnStatus[]).filter((s) => EARLY_RETURN_KIND[s] === "refusal"),
);

export const ERROR_MAX_CHARS = 500;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RunRow = {
  tenant_id: string;
  billing_month: string;
  ran_by: string | null;
  mode: string | null;
  status: string;
  sealed: boolean;
  invoices_created: number;
  classes_still_incomplete: number | null;
  unclaimed_billable: number | null;
  earlier_unbilled_month: string | null;
  blocking: Json[] | null;
  unclaimed_students: Json[] | null;
  message: string | null;
  error: string | null;
  duration_ms: number | null;
};

function ranBy(opts: GenerateOptions): string | null {
  const id = opts.requested_by;
  return typeof id === "string" && UUID_RE.test(id) ? id : null;
}

export function toRunRows(
  result: GenerateResult,
  opts: GenerateOptions,
  scopedDurationMs?: number
): RunRow[] {
  const runs = result.per_tenant ?? [result];
  return runs
    .filter((r) => !!r.tenant_id && !NON_ATTEMPT_STATUSES.has(r.status))
    .map((r) => ({
      tenant_id: r.tenant_id!,
      billing_month: r.billing_month,
      ran_by: ranBy(opts),
      mode: r.mode ?? opts.mode ?? null,
      status: r.status,
      sealed: r.sealed === true,
      invoices_created: r.invoices_created ?? 0,
      classes_still_incomplete: r.classes_still_incomplete ?? null,
      unclaimed_billable: r.unclaimed_billable ?? null,
      earlier_unbilled_month: r.earlier_unbilled_month ?? null,
      blocking: r.blocking?.length ? r.blocking : null,
      unclaimed_students: r.unclaimed_students?.length ? r.unclaimed_students : null,
      message: r.message ?? null,
      error: null,
      duration_ms: durationFor(result.per_tenant ? undefined : scopedDurationMs, r),
    }));
}

function durationFor(scopedMs: number | undefined, r: GenerateResult): number | null {
  const ms = scopedMs ?? r.timings_ms?.total;
  return typeof ms === "number" && Number.isFinite(ms) && ms >= 0 ? Math.round(ms) : null;
}

export function toErrorRows(opts: GenerateOptions, e: unknown, durationMs?: number): RunRow[] {
  if (!opts.tenant_id || !opts.billing_month) return [];
  const msg = e instanceof Error ? e.message : String(e);
  return [
    {
      tenant_id: opts.tenant_id,
      billing_month: opts.billing_month,
      ran_by: ranBy(opts),
      mode: opts.mode ?? null,
      status: "error",
      sealed: false,
      invoices_created: 0,
      classes_still_incomplete: null,
      unclaimed_billable: null,
      earlier_unbilled_month: null,
      blocking: null,
      unclaimed_students: null,
      message: null,
      error: msg.slice(0, ERROR_MAX_CHARS),
      duration_ms:
        typeof durationMs === "number" && Number.isFinite(durationMs) && durationMs >= 0
          ? Math.round(durationMs)
          : null,
    },
  ];
}

export async function recordRuns(
  supabase: SupabaseClient<Database>,
  rows: RunRow[]
): Promise<{ recorded: number }> {
  if (!rows.length) return { recorded: 0 };
  try {
    const { error } = await insertRunRows(supabase, rows);
    if (error) {
      console.error("[runLog] billing_runs insert failed:", error.message);
      return { recorded: 0 };
    }
    return { recorded: rows.length };
  } catch (e) {
    console.error("[runLog] billing_runs insert threw:", (e as Error).message);
    return { recorded: 0 };
  }
}
