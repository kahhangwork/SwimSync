
import {
  assert,
  assertEquals,
  assertRejects,
  assertStringIncludes,
} from "jsr:@std/assert@1";
import { generateInvoices } from "../core.ts";
import { emailCreatedInvoices, retryUnsentInvoiceEmails } from "../domain/emailDelivery.ts";
import {
  newScenario,
  monthEnded,
  getInvoice,
  checkInvariants,
  svc,
} from "./helpers.ts";


Deno.test("credit note is applied FIFO to the next invoice; invariants hold", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-06") });
  try {
    const j1 = await s.addSession("2026-05-02"); await s.mark(j1, "present");
    const j2 = await s.addSession("2026-05-09"); await s.mark(j2, "present");
    await s.completeMonth("2026-05");
    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-05", now: s.now });

    await s.mark(j1, "absent");
    assertEquals(await s.creditBalance(), 30);

    const f1 = await s.addSession("2026-06-06"); await s.mark(f1, "present");
    const f2 = await s.addSession("2026-06-13"); await s.mark(f2, "present");
    await s.completeMonth("2026-06");
    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-06" , now: s.now });

    const inv = await getInvoice(s.db, s.parentId, "2026-06");
    assertEquals(inv!.gross, 60);
    assertEquals(inv!.credit_applied, 30);
    assertEquals(inv!.net, 30);
    assertEquals(await s.creditBalance(), 0);

    const chk = await checkInvariants(s.db, s.parentId);
    assert(chk.ok, chk.problems.join("; "));
  } finally {
    await s.teardown();
  }
});

Deno.test("carry-forward: credit exceeding the invoice leaves a partial note and reconciles", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-08") });
  try {
    const m1 = await s.addSession("2026-07-04"); await s.mark(m1, "present");
    await s.completeMonth("2026-07");
    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-07", now: s.now });

    await s.mark(m1, "absent");
    assertEquals(await s.creditBalance(), 30);

    await s.setRate({ from: "2026-08-01", price: 20 });
    const n1 = await s.addSession("2026-08-01"); await s.mark(n1, "present");
    await s.completeMonth("2026-08");
    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-08", now: s.now });

    const inv = await getInvoice(s.db, s.parentId, "2026-08");
    assertEquals(inv!.gross, 20);
    assertEquals(inv!.credit_applied, 20);
    assertEquals(inv!.net, 0);
    assertEquals(inv!.status, "paid");
    assertEquals(await s.creditBalance(), 10);

    const { data: notes } = await s.db
      .from("credit_notes")
      .select("id, status")
      .eq("parent_id", s.parentId);
    assertEquals(notes!.length, 1);
    assertEquals(notes![0].status, "available");

    const chk = await checkInvariants(s.db, s.parentId);
    assert(chk.ok, chk.problems.join("; "));
  } finally {
    await s.teardown();
  }
});

Deno.test("credit_applied records the ACTUAL draw, not the estimate, when balance and notes disagree", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-06") });
  try {
    await s.setRate({ from: "2026-05-01", price: 20 });
    const j1 = await s.addSession("2026-05-02"); await s.mark(j1, "present");
    await s.completeMonth("2026-05");
    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-05", now: s.now });
    await s.mark(j1, "absent");
    assertEquals(await s.creditBalance(), 20);

    await s.db.from("parent_tenant_balances")
      .update({ credit_balance: 30 })
      .eq("parent_id", s.parentId).eq("tenant_id", s.tenantId).throwOnError();

    await s.setRate({ from: "2026-06-01", price: 30 });
    const f1 = await s.addSession("2026-06-06"); await s.mark(f1, "present");
    const f2 = await s.addSession("2026-06-13"); await s.mark(f2, "present");
    await s.completeMonth("2026-06");
    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-06", now: s.now });

    const inv = await getInvoice(s.db, s.parentId, "2026-06");
    assertEquals(inv!.credit_applied, 20);
    assertEquals(inv!.net, 40);
    assertEquals(await s.creditBalance(), 10);
  } finally {
    await s.teardown();
  }
});

Deno.test("debit_balance is folded onto the next invoice: net = gross + debit", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-06") });
  try {
    await s.db.from("parent_tenant_balances")
      .upsert({ parent_id: s.parentId, tenant_id: s.tenantId, credit_balance: 0, debit_balance: 25 }).throwOnError();

    const f1 = await s.addSession("2026-06-06"); await s.mark(f1, "present");
    await s.completeMonth("2026-06");
    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-06", now: s.now });

    const inv = await getInvoice(s.db, s.parentId, "2026-06");
    assertEquals(inv!.gross, 30);
    assertEquals(inv!.balance_adjustment, 25);
    assertEquals(inv!.credit_applied, 0);
    assertEquals(inv!.net, 55);
    assertEquals(inv!.status, "outstanding");

    const { data: bal } = await s.db.from("parent_tenant_balances")
      .select("debit_balance").eq("parent_id", s.parentId).eq("tenant_id", s.tenantId).single();
    assertEquals(Number(bal!.debit_balance), 0);

    const chk = await checkInvariants(s.db, s.parentId);
    assert(chk.ok, chk.problems.join("; "));
  } finally {
    await s.teardown();
  }
});

Deno.test("credit and debit NET on the next invoice (50 credit + 30 debit on a 20 invoice → 0)", async () => {
  const s = await newScenario({ price: 50, billing: monthEnded("2026-06") });
  try {
    const j1 = await s.addSession("2026-05-02"); await s.mark(j1, "present");
    await s.completeMonth("2026-05");
    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-05", now: s.now });
    await s.mark(j1, "absent");
    assertEquals(await s.creditBalance(), 50);

    await s.db.from("parent_tenant_balances")
      .update({ debit_balance: 30 }).eq("parent_id", s.parentId).eq("tenant_id", s.tenantId).throwOnError();

    await s.setRate({ from: "2026-06-01", price: 20 });
    const f1 = await s.addSession("2026-06-06"); await s.mark(f1, "present");
    await s.completeMonth("2026-06");
    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-06", now: s.now });

    const inv = await getInvoice(s.db, s.parentId, "2026-06");
    assertEquals(inv!.gross, 20);
    assertEquals(inv!.balance_adjustment, 30);
    assertEquals(inv!.credit_applied, 50);
    assertEquals(inv!.net, 0);
    assertEquals(inv!.status, "paid");
    assertEquals(await s.creditBalance(), 0);
    const { data: bal } = await s.db.from("parent_tenant_balances")
      .select("debit_balance").eq("parent_id", s.parentId).eq("tenant_id", s.tenantId).single();
    assertEquals(Number(bal!.debit_balance), 0);

    const chk = await checkInvariants(s.db, s.parentId);
    assert(chk.ok, chk.problems.join("; "));
  } finally {
    await s.teardown();
  }
});
