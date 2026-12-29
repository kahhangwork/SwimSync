import { MONTH, seedMonth } from "../../supabase/functions/generate-invoices/bench/seed.ts";
import { pathToFileURL } from "node:url";

if (Deno.env.get("RUNNER_ENVIRONMENT") !== "github-hosted" || Deno.env.get("SUPABASE_URL") !== "http://127.0.0.1:54321") {
  throw new Error("Expected a disposable runner and a local database");
}
const { generateInvoices } = await import(pathToFileURL(Deno.cwd() + "/core.ts").href);
const { s, now, labels } = await seedMonth({ classes: 12, perClass: 5, generate: generateInvoices });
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
if (result.created?.length !== result.invoices_created) throw new Error("Missing returned invoices");
const { data: stored } = await s.db.from("invoices").select("id,parent_id")
  .eq("tenant_id", s.tenantId).eq("billing_month", MONTH).throwOnError();
const owners = new Map(stored.map(row => [row.id, row.parent_id]));
const created = result.created.map(({ invoice_id, parent_id, tenant_id, items, ...bill }) => {
  if (owners.get(invoice_id) !== parent_id || !labels.has(parent_id) || tenant_id !== s.tenantId) {
    throw new Error("Unknown invoice owner");
  }
  owners.delete(invoice_id);
  return {
    ...bill, family: parent_id.slice(-3),
    items: items.map(({ student_id, ...line }) => {
      if (!labels.has(student_id)) throw new Error("Unknown invoice student");
      return { ...line, student_id: labels.get(student_id) };
    }),
  };
});
if (owners.size) throw new Error("Invoice missing from engine response");
await Deno.writeTextFile(Deno.args[0], JSON.stringify(created));
