
import {
  assertEquals,
  assertNotEquals,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { newScenario, svcLinkReplacedAfterLookup } from "../generate-invoices/test/helpers.ts";
import { claimInvoice, lookupInvoice, serializePublicInvoice } from "./core.ts";


const ROW = {
  net_amount: 300,
  billing_month: "2026-07",
  status: "outstanding",
  paid_claimed_at: null,
  due_date: "2026-08-14",
  is_overdue: false,
  not_received_at: null,
  reference_number: "INV-2026-0001",
  tenants: { display_name: "Swim A", paynow_uen: null, paynow_mobile: "91234567" },
  invoice_items: [
    { student_name: "Alice Tan" },
    { student_name: "Alice Tan" },
    { student_name: "Ben Tan" },
  ],
};

Deno.test("serializer: the public key set is EXACT — a new key is a failure", () => {
  assertEquals(Object.keys(serializePublicInvoice(ROW)).sort(), [
    "amount",
    "billing_month",
    "business_name",
    "due_date",
    "is_overdue",
    "paid_claimed_at",
    "payment_not_received",
    "paynow_mobile",
    "paynow_uen",
    "reference",
    "status",
    "students",
  ]);
});

Deno.test("serializer: first names only, deduplicated — never a full child name", () => {
  assertEquals(serializePublicInvoice(ROW).students, ["Alice", "Ben"]);
});

Deno.test("serializer: survives the PostgREST array-embed shape and null items", () => {
  const arrShape = serializePublicInvoice({
    ...ROW,
    tenants: [ROW.tenants],
    invoice_items: null,
  });
  assertEquals(arrShape.business_name, "Swim A");
  assertEquals(arrShape.students, []);
});

Deno.test("serializer: both PayNow numbers reach the page, each in its own field", () => {
  const paynow = (tenant: Record<string, unknown>) => {
    const inv = serializePublicInvoice({ ...ROW, tenants: tenant });
    return [inv.paynow_uen, inv.paynow_mobile];
  };
  assertEquals(paynow({ paynow_uen: "201912345K", paynow_mobile: "91234567" }), ["201912345K", "91234567"]);
  assertEquals(paynow({ paynow_uen: "201912345K", paynow_mobile: null }), ["201912345K", null]);
  assertEquals(paynow({ paynow_uen: null, paynow_mobile: "91234567" }), [null, "91234567"]);
  assertEquals(paynow({}), [null, null]);
});


async function invoiceFixture(due_date?: string) {
  const s = await newScenario();
  const { data, error } = await s.db
    .from("invoices")
    .insert({
      parent_id: s.parentId,
      tenant_id: s.tenantId,
      billing_month: "2026-06",
      gross_amount: 120,
      net_amount: 120,
      ...(due_date ? { due_date } : {}),
    })
    .select("public_token, reference_number")
    .single();
  if (error || !data) throw new Error(`fixture invoice: ${error?.message}`);
  return { s, token: data.public_token as string, ref: data.reference_number as string };
}

Deno.test("lookup: a real token returns the invoice; the trigger's ref rides along", async () => {
  const { s, token, ref } = await invoiceFixture();
  try {
    const inv = await lookupInvoice(s.db, token);
    assertNotEquals(inv, null);
    assertEquals(inv!.amount, 120);
    assertEquals(inv!.billing_month, "2026-06");
    assertEquals(inv!.reference, ref);
    assertEquals(inv!.status, "outstanding");
  } finally {
    await s.teardown();
  }
});

Deno.test("serializer: is_overdue is strictly true-or-false (a null reads not overdue)", () => {
  assertEquals(serializePublicInvoice({ ...ROW, is_overdue: null }).is_overdue, false);
  assertEquals(serializePublicInvoice({ ...ROW, is_overdue: true }).is_overdue, true);
});

Deno.test("lookup: a fresh invoice carries its due date and is not overdue", async () => {
  const { s, token } = await invoiceFixture();
  try {
    const inv = await lookupInvoice(s.db, token);
    assertNotEquals(inv, null);
    assertEquals(/^\d{4}-\d{2}-\d{2}$/.test(inv!.due_date), true);
    assertEquals(inv!.is_overdue, false);
  } finally {
    await s.teardown();
  }
});

Deno.test("lookup: past its due date → overdue, and a claim does not change the SQL answer", async () => {
  const { s, token } = await invoiceFixture("2026-01-01");
  try {
    const inv = await lookupInvoice(s.db, token);
    assertEquals(inv!.due_date, "2026-01-01");
    assertEquals(inv!.is_overdue, true);
    await claimInvoice(s.db, token);
    const claimed = await lookupInvoice(s.db, token);
    assertEquals(claimed!.is_overdue, true);
    assertNotEquals(claimed!.paid_claimed_at, null);
  } finally {
    await s.teardown();
  }
});

Deno.test("lookup: malformed and unknown tokens are both null — no oracle between them", async () => {
  const { s } = await invoiceFixture();
  try {
    assertEquals(await lookupInvoice(s.db, "not-a-token"), null);
    assertEquals(await lookupInvoice(s.db, ""), null);
    assertEquals(await lookupInvoice(s.db, "0".repeat(32)), null);
  } finally {
    await s.teardown();
  }
});

Deno.test("claim: stamps once, then stays idempotent at the first timestamp", async () => {
  const { s, token } = await invoiceFixture();
  try {
    const first = await claimInvoice(s.db, token);
    assertNotEquals(first, null);
    const second = await claimInvoice(s.db, token);
    assertEquals(second!.paid_claimed_at, first!.paid_claimed_at);

    const inv = await lookupInvoice(s.db, token);
    assertEquals(inv!.paid_claimed_at, first!.paid_claimed_at);
  } finally {
    await s.teardown();
  }
});

Deno.test("claim: a link replaced while it is being pressed records nothing", async () => {
  const { s, token } = await invoiceFixture();
  try {
    const next = crypto.randomUUID().replaceAll("-", "");
    assertEquals(await claimInvoice(svcLinkReplacedAfterLookup("invoices", token, next), token), null);
    assertEquals((await lookupInvoice(s.db, next))!.paid_claimed_at, null);
    assertNotEquals(await claimInvoice(s.db, next), null);
  } finally {
    await s.teardown();
  }
});

Deno.test("claim: a payment recorded on the new link is not shown to the old one", async () => {
  const { s, token } = await invoiceFixture();
  try {
    const next = crypto.randomUUID().replaceAll("-", "");
    const old = svcLinkReplacedAfterLookup("invoices", token, next, new Date().toISOString());
    assertEquals(await claimInvoice(old, token), null);
    assertNotEquals((await lookupInvoice(s.db, next))!.paid_claimed_at, null);
  } finally {
    await s.teardown();
  }
});

Deno.test("not received: the page is told, and a new claim clears it", async () => {
  const { s, token } = await invoiceFixture();
  try {
    assertEquals((await lookupInvoice(s.db, token))!.payment_not_received, false);
    await s.db.from("invoices").update({ not_received_at: new Date().toISOString() })
      .eq("public_token", token).throwOnError();
    assertEquals((await lookupInvoice(s.db, token))!.payment_not_received, true);
    assertNotEquals(await claimInvoice(s.db, token), null);
    const claimed = await lookupInvoice(s.db, token);
    assertEquals(claimed!.payment_not_received, false);
    assertNotEquals(claimed!.paid_claimed_at, null);
  } finally {
    await s.teardown();
  }
});

Deno.test("claim: a paid invoice is null — same not-found as an unknown token", async () => {
  const { s, token } = await invoiceFixture();
  try {
    await s.db
      .from("invoices")
      .update({ status: "paid", paid_at: new Date().toISOString() })
      .eq("public_token", token).throwOnError();
    assertEquals(await claimInvoice(s.db, token), null);
  } finally {
    await s.teardown();
  }
});
