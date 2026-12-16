
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";
import * as repo from "../dao/billing.repo.ts";
import type { EarlyReturn, InvoiceItem } from "../types.ts";

export async function dropDrawnLessons(
  supabase: SupabaseClient<Database>,
  parentItems: Map<string, InvoiceItem[]>,
  c: { tenantId: string; billingMonth: string; mode: "auto" | "manual"; force: boolean; log: unknown[] }
): Promise<{ stop: EarlyReturn } | { go: true }> {
  const { tenantId, billingMonth, mode, force, log } = c;

  const itemSessionIds = [
    ...new Set([...parentItems.values()].flat().map((i) => i.lesson_session_id)),
  ];
  const drawnKeys = new Set<string>();
  for (let i = 0; i < itemSessionIds.length; i += 200) {
    const { data: drawnRows, error: drawnErr } = await repo.readDrawnChunk(supabase, itemSessionIds, i);
    if (drawnErr || !drawnRows) {
      return { stop: packageModeUnreadable(
        drawnErr ? drawnErr.message : "the package draws could not be read"
      ) };
    }
    for (const r of drawnRows) {
      drawnKeys.add(`${r.lesson_session_id}:${r.student_id}`);
    }
  }
  if (drawnKeys.size) {
    for (const [parentId, items] of parentItems) {
      parentItems.set(
        parentId,
        items.filter((i) => !drawnKeys.has(`${i.lesson_session_id}:${i.student_id}`))
      );
    }
  }

  function packageModeUnreadable(reason: string): EarlyReturn {
    return {
      tenant_id: tenantId,
      billing_month: billingMonth,
      mode,
      forced: force,
      status: "package_mode_unreadable",
      invoices_created: 0,
      sealed: false,
      message:
        `Could not read which lessons a package has already paid for (${reason}). ` +
        `No invoices were generated and the month was left open — generate again.`,
      results: log,
    };
  }

  return { go: true };
}
