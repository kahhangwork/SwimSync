
import {
  assertEquals,
  assertNotEquals,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { newScenario, svcLinkReplacedAfterLookup } from "../generate-invoices/test/helpers.ts";
import {
  claimPackage,
  lookupPackage,
  serializePublicPackage,
  validUntilPreview,
} from "./core.ts";


const ROW = {
  reference_number: "PKG-2026-0001",
  total_value: 320,
  amount_payable: 288,
  discount_amount: 32,
  name: "8 Group Lessons",
  lesson_count: 8,
  rate_per_lesson: 40,
  start_date: "2026-09-01",
  carried_over_start: null,
  validity_weeks: 4,
  no_expiry: false,
  status: "pending",
  paid_claimed_at: null,
  not_received_at: null,
  tenants: { display_name: "Swim A", paynow_uen: null, paynow_mobile: "91234567" },
};

Deno.test("serializer: the public key set is EXACT — a new key is a failure", () => {
  assertEquals(Object.keys(serializePublicPackage(ROW)).sort(), [
    "amount",
    "business_name",
    "discount_amount",
    "lesson_count",
    "no_expiry",
    "package_name",
    "paid_claimed_at",
    "payment_not_received",
    "paynow_mobile",
    "paynow_uen",
    "rate",
    "reference",
    "start_date",
    "status",
    "total_value",
    "valid_until_preview",
  ]);
});

Deno.test("serializer: amount is what's PAYABLE, not the package's worth (D14)", () => {
  const p = serializePublicPackage(ROW);
  assertEquals(p.valid_until_preview, "2026-09-29");
  assertEquals(p.amount, 288);
  assertEquals(p.total_value, 320);
  assertEquals(p.discount_amount, 32);
  assertEquals(p.package_name, "8 Group Lessons");
});

Deno.test("serializer: no end date gives the flag and no date from the placeholder weeks", () => {
  const p = serializePublicPackage({ ...ROW, validity_weeks: 37, no_expiry: true });
  assertEquals([p.no_expiry, p.valid_until_preview], [true, null]);
});

Deno.test("preview: null start or weeks yields null (a parent's own request)", () => {
  assertEquals(validUntilPreview(null, 4), null);
  assertEquals(validUntilPreview("2026-09-01", null), null);
  assertEquals(validUntilPreview("2026-09-01", 0), null);
});

Deno.test("serializer: a carried-over package counts from its ORIGINAL start", () => {
  const p = serializePublicPackage({
    ...ROW,
    status: "active",
    start_date: "2026-11-18",
    carried_over_start: "2026-10-21",
    validity_weeks: 10,
  });
  assertEquals(p.start_date, "2026-10-21");
  assertEquals(p.valid_until_preview, "2026-12-30");
});

Deno.test("serializer: survives the PostgREST array-embed shape", () => {
  const p = serializePublicPackage({ ...ROW, tenants: [ROW.tenants] });
  assertEquals(p.business_name, "Swim A");
});

Deno.test("serializer: both PayNow numbers reach the page, each in its own field", () => {
  const paynow = (tenant: Record<string, unknown>) => {
    const p = serializePublicPackage({ ...ROW, tenants: tenant });
    return [p.paynow_uen, p.paynow_mobile];
  };
  assertEquals(paynow({ paynow_uen: "201912345K", paynow_mobile: "91234567" }), ["201912345K", "91234567"]);
  assertEquals(paynow({ paynow_uen: "201912345K", paynow_mobile: null }), ["201912345K", null]);
  assertEquals(paynow({ paynow_uen: null, paynow_mobile: "91234567" }), [null, "91234567"]);
  assertEquals(paynow({}), [null, null]);
});


async function offerFixture(startDate = "2026-09-01") {
  const s = await newScenario();
  const { data: prod, error: prodErr } = await s.db
    .from("package_products")
    .insert({
      tenant_id: s.tenantId,
      name: "8 Group Lessons",
      category_id: s.categoryId,
      lesson_count: 8,
      rate_per_lesson: 40,
      validity_months: 12,
      validity_weeks: 4,
    })
    .select("id")
    .single();
  if (prodErr || !prod) throw new Error(`fixture product: ${prodErr?.message}`);

  const { data, error } = await s.db
    .from("parent_packages")
    .insert({
      tenant_id: s.tenantId,
      parent_id: s.parentId,
      product_id: prod.id,
      status: "pending",
      start_date: startDate,
      offered_by: s.coachProfileId,
      offered_at: new Date().toISOString(),
    })
    .select("id, public_token, reference_number")
    .single();
  if (error || !data) throw new Error(`fixture offer: ${error?.message}`);
  return {
    s,
    id: data.id as string,
    token: data.public_token as string,
    ref: data.reference_number as string,
  };
}

Deno.test("lookup: a real token returns the offer; the trigger's ref rides along", async () => {
  const { s, token, ref } = await offerFixture();
  try {
    const p = await lookupPackage(s.db, token);
    assertNotEquals(p, null);
    assertEquals(p!.amount, 320);
    assertEquals(p!.reference, ref);
    assertEquals(p!.status, "pending");
    assertEquals(p!.valid_until_preview, "2026-09-29");
  } finally {
    await s.teardown();
  }
});

Deno.test("lookup: malformed and unknown tokens are both null — no oracle", async () => {
  const { s } = await offerFixture();
  try {
    assertEquals(await lookupPackage(s.db, "not-a-token"), null);
    assertEquals(await lookupPackage(s.db, ""), null);
    assertEquals(await lookupPackage(s.db, "0".repeat(32)), null);
  } finally {
    await s.teardown();
  }
});

Deno.test("RISK 9: a suspended business is not-found for GET and claim", async () => {
  const { s, token } = await offerFixture();
  try {
    await s.db.from("tenants")
      .update({ suspended_at: new Date().toISOString() })
      .eq("id", s.tenantId).throwOnError();
    assertEquals(await lookupPackage(s.db, token), null);
    assertEquals(await claimPackage(s.db, token), null);
  } finally {
    await s.teardown();
  }
});

Deno.test("claim: stamps once on a pending offer, then idempotent", async () => {
  const { s, token } = await offerFixture();
  try {
    const first = await claimPackage(s.db, token);
    assertNotEquals(first, null);
    const second = await claimPackage(s.db, token);
    assertEquals(second!.paid_claimed_at, first!.paid_claimed_at);
    const p = await lookupPackage(s.db, token);
    assertEquals(p!.paid_claimed_at, first!.paid_claimed_at);
  } finally {
    await s.teardown();
  }
});

Deno.test("claim: a link replaced while it is being pressed records nothing", async () => {
  const { s, token } = await offerFixture();
  try {
    const next = crypto.randomUUID().replaceAll("-", "");
    assertEquals(await claimPackage(svcLinkReplacedAfterLookup("parent_packages", token, next), token), null);
    assertEquals((await lookupPackage(s.db, next))!.paid_claimed_at, null);
    assertNotEquals(await claimPackage(s.db, next), null);
  } finally {
    await s.teardown();
  }
});

Deno.test("claim: a payment recorded on the new link is not shown to the old one", async () => {
  const { s, token } = await offerFixture();
  try {
    const next = crypto.randomUUID().replaceAll("-", "");
    const old = svcLinkReplacedAfterLookup("parent_packages", token, next, new Date().toISOString());
    assertEquals(await claimPackage(old, token), null);
    assertNotEquals((await lookupPackage(s.db, next))!.paid_claimed_at, null);
  } finally {
    await s.teardown();
  }
});

Deno.test("not received: the page is told, and a new claim clears it", async () => {
  const { s, id, token } = await offerFixture();
  try {
    assertEquals((await lookupPackage(s.db, token))!.payment_not_received, false);
    await s.db.from("parent_packages").update({ not_received_at: new Date().toISOString() })
      .eq("id", id).throwOnError();
    assertEquals((await lookupPackage(s.db, token))!.payment_not_received, true);
    assertNotEquals(await claimPackage(s.db, token), null);
    const claimed = await lookupPackage(s.db, token);
    assertEquals(claimed!.payment_not_received, false);
    assertNotEquals(claimed!.paid_claimed_at, null);
  } finally {
    await s.teardown();
  }
});

Deno.test("RISK 5: claim on a cancelled offer is null — a stale link cannot re-arm", async () => {
  const { s, id, token } = await offerFixture();
  try {
    await s.db.from("parent_packages").update({ status: "cancelled" }).eq("id", id).throwOnError();
    assertEquals(await claimPackage(s.db, token), null);
  } finally {
    await s.teardown();
  }
});

Deno.test("RISK 5: claim on an already-active package is null", async () => {
  const { s, id, token } = await offerFixture();
  try {
    await s.db.from("parent_packages").update({ status: "active" }).eq("id", id).throwOnError();
    assertEquals(await claimPackage(s.db, token), null);
  } finally {
    await s.teardown();
  }
});
