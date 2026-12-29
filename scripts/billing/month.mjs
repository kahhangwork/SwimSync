import { MONTH, seedMonth } from "../../supabase/functions/generate-invoices/bench/seed.ts";
import { pathToFileURL } from "node:url";

if (Deno.env.get("RUNNER_ENVIRONMENT") !== "github-hosted" || Deno.env.get("SUPABASE_URL") !== "http://127.0.0.1:54321") {
  throw new Error("Expected a disposable runner and a local database");
}
const { generateInvoices } = await import(pathToFileURL(Deno.cwd() + "/core.ts").href);
const { s, now } = await seedMonth({ classes: 12, perClass: 5, generate: generateInvoices });
await s.db.from("parent_tenant_balances").upsert({
  parent_id: "beec0000-0000-4000-8000-000000000005", tenant_id: s.tenantId, debit_balance: 15,
}).throwOnError();
const { data } = await s.db.from("attendance").select("id,lesson_sessions!inner(session_date)")
  .eq("student_id", "beec1000-0000-4000-8000-000000007000").eq("status", "present").throwOnError();
const first = data.map(row => ({ id: row.id, date: [row.lesson_sessions].flat()[0].session_date }))
  .sort((a, b) => a.date.localeCompare(b.date))[0];
if (!first || !first.date.startsWith(MONTH)) throw new Error("Missing trial lesson");
await s.db.from("attendance").update({ status: "trial_free" }).eq("id", first.id).select("id").single().throwOnError();
const result = await generateInvoices(s.db, { tenant_id: s.tenantId, mode: "manual", billing_month: MONTH, now });
if (!result.sealed || !result.invoices_created || !result.status.startsWith("complete")) {
  throw new Error("Comparison month did not close: " + result.status);
}
