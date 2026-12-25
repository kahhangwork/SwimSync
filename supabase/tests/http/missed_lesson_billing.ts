import { assertEquals } from "jsr:@std/assert@1";
import { generateInvoices } from "../../functions/generate-invoices/core.ts";
import { monthEnded, newScenario, type Scenario } from "../../functions/generate-invoices/test/helpers.ts";

const CONTAINER = Deno.env.get("DB_CONTAINER") ?? "supabase_db_SwimSync";
const DATABASE = Deno.env.get("TEST_DATABASE") ?? "postgres";

async function sql(statement: string): Promise<void> {
  const { success, stderr } = await new Deno.Command("docker", {
    args: ["exec", CONTAINER, "psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", DATABASE, "-c", statement],
  }).output();
  if (!success) throw new Error(new TextDecoder().decode(stderr));
}

async function school(charging: boolean, enrolledAt = "2026-11-01"): Promise<Scenario> {
  const s = await newScenario({ price: 30, enrolledAt, billing: { ...monthEnded("2026-11"), enrolledAt } });
  if (charging) {
    await sql(`INSERT INTO absence_charge_terms (tenant_id, enabled, notice_hours, changed_at, changed_by)
               VALUES ('${s.tenantId}', true, 4, '2026-09-01 10:00+08', '${s.coachProfileId}')`);
  }
  return s;
}

const generate = (s: Scenario) =>
  generateInvoices(s.db, { tenant_id: s.tenantId, mode: "manual", billing_month: "2026-11", now: s.now });

async function lines(s: Scenario) {
  const { data } = await s.db.from("invoice_items")
    .select("session_date, attendance_status, amount, invoices!inner(tenant_id)")
    .eq("invoices.tenant_id", s.tenantId).order("session_date").throwOnError();
  return (data ?? []).map((i) => [i.session_date, i.attendance_status, Number(i.amount)]);
}

async function inSchool(charging: boolean, run: (s: Scenario) => Promise<void>, enrolledAt?: string) {
  const s = await school(charging, enrolledAt);
  try {
    await run(s);
  } finally {
    await sql(`DELETE FROM absence_charge_terms WHERE tenant_id = '${s.tenantId}'`);
    await s.teardown();
  }
}

async function attendedAndMissed(s: Scenario): Promise<string> {
  await s.mark(await s.addSession("2026-11-07"), "present");
  const missed = await s.addSession("2026-11-14");
  await s.mark(missed, "absent");
  await s.completeMonth("2026-11");
  return missed;
}

Deno.test("charging on: a miss without notice is a line at the class price, and the email knows it was missed", async () => {
  await inSchool(true, async (s) => {
    await attendedAndMissed(s);
    const res = await generate(s);
    assertEquals(await lines(s), [["2026-11-07", "present", 30], ["2026-11-14", "absent", 30]]);
    assertEquals(res.created?.[0].net, 60);
    assertEquals(res.created?.[0].items.map((i) => [i.session_date, i.missed]).sort(), [["2026-11-07", false], ["2026-11-14", true]]);
  });
});

Deno.test("charging off: the same month bills only the lesson attended", async () => {
  await inSchool(false, async (s) => {
    await attendedAndMissed(s);
    const res = await generate(s);
    assertEquals(await lines(s), [["2026-11-07", "present", 30]]);
    assertEquals(res.created?.[0].net, 30);
  });
});

Deno.test("a charged miss corrected after the invoice gives the money back once", async () => {
  await inSchool(true, async (s) => {
    const missed = await attendedAndMissed(s);
    await generate(s);
    await s.mark(missed, "cancelled_rain");
    assertEquals(await s.tenantCreditBalance(), 30);
    await s.mark(missed, "cancelled_coach");
    assertEquals(await s.tenantCreditBalance(), 30);
  });
});

for (const charging of [true, false]) {
  Deno.test(`an earlier month holding only a miss ${charging ? "stops" : "does not stop"} the next month when charging is ${charging ? "on" : "off"}`, async () => {
    await inSchool(charging, async (s) => {
      await s.mark(await s.addSession("2026-10-10"), "absent");
      await s.completeMonth("2026-10", undefined, s.now);
      await s.mark(await s.addSession("2026-11-07"), "present");
      await s.completeMonth("2026-11");
      const res = await generate(s);
      assertEquals(
        [res.status, res.earlier_unbilled_month],
        charging ? ["earlier_month_unbilled", "2026-10"] : ["complete — billing month sealed", undefined],
      );
    }, "2026-10-01");
  });
}
