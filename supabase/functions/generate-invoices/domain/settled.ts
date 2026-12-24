import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";
import * as repo from "../dao/billing.repo.ts";
import type { InvoiceItem } from "../types.ts";

type Lesson = { student_id: string; session_date: string };

export async function settledLessons(
  supabase: SupabaseClient<Database>,
  tenantId: string,
  studentIds: readonly string[]
): Promise<(lesson: Lesson) => boolean> {
  const through = new Map<string, string>();
  for (const s of await repo.readSettlementsIn(supabase, tenantId, [...studentIds])) {
    const prev = through.get(s.student_id);
    if (!prev || s.settled_through > prev) through.set(s.student_id, s.settled_through);
  }
  return ({ student_id, session_date }) => {
    const until = through.get(student_id);
    return until !== undefined && session_date <= until;
  };
}

export async function dropSettledLessons(
  supabase: SupabaseClient<Database>,
  parentItems: Map<string, InvoiceItem[]>,
  c: { tenantId: string; log: unknown[] }
): Promise<void> {
  const isSettled = await settledLessons(
    supabase,
    c.tenantId,
    [...parentItems.values()].flat().map((i) => i.student_id)
  );
  for (const [parentId, items] of parentItems) {
    const settled = items.filter(isSettled);
    if (!settled.length) continue;
    c.log.push({
      parent_id: parentId,
      skipped: "settled_outside",
      lessons: settled.map((i) => `${i.session_date} ${i.class_title}`),
    });
    parentItems.set(parentId, items.filter((i) => !isSettled(i)));
  }
}
