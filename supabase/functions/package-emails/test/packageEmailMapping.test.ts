
import { assertEquals } from "jsr:@std/assert@1";
import {
  buildConfirmedHtml,
  buildConfirmedSubject,
  buildOfferedHtml,
  buildOfferedSubject,
  buildRequestedHtml,
  buildRequestedSubject,
  type PackageEmailData,
} from "../domain/email.ts";
import {
  packageEmailContent,
  packageEmailData,
  packageEmailParties,
  type PackageRow,
  referralRewardEmail,
  type RewardRow,
} from "../domain/packageEmailMapping.ts";

const reward = (over: Record<string, unknown> = {}) =>
  ({
    id: "r1",
    tenant_id: "t1",
    parent_id: "p1",
    expires_at: "2026-12-31T16:30:00+00:00",
    parents: { profiles: { full_name: "Referrer Parent", email: "referrer@example.test" } },
    tenants: {
      display_name: "Little Fins",
      logo_url: "https://logo.test/l.png",
      referral_discount_type: "percent",
      referral_discount_value: 10,
    },
    ...over,
  }) as unknown as RewardRow;

const pkg = (over: Record<string, unknown> = {}) =>
  ({
    id: "k1",
    status: "pending",
    name: "10-lesson pack",
    lesson_count: 10,
    rate_per_lesson: 35,
    total_value: 350,
    amount_payable: 320,
    discount_amount: 30,
    expires_on: "2027-03-01",
    start_date: "2026-12-01",
    no_expiry: false,
    public_token: "0123456789abcdef0123456789abcdef",
    offered_by: "admin-1",
    tenant_id: "t1",
    parents: { profile_id: "prof-1", profiles: { full_name: "Pat Parent", email: "pat@example.test" } },
    tenants: { display_name: "Little Fins", logo_url: null },
    ...over,
  }) as unknown as PackageRow;

Deno.test("referral: the recipient is the REWARD's parent, data from the reward's tenant", () => {
  const { to, data } = referralRewardEmail(reward());
  assertEquals(to, "referrer@example.test");
  assertEquals(data, {
    businessName: "Little Fins",
    logoUrl: "https://logo.test/l.png",
    discountType: "percent",
    discountValue: 10,
    invoiceDiscountType: null,
    invoiceDiscountValue: null,
    expiresOn: "2027-01-01",
  });
});

Deno.test("referral: an ARRAY embed gives exactly what the object embed gives", () => {
  const asArrays = reward({
    parents: [{ profiles: [{ full_name: "Referrer Parent", email: "referrer@example.test" }] }],
    tenants: [{
      display_name: "Little Fins",
      logo_url: "https://logo.test/l.png",
      referral_discount_type: "percent",
      referral_discount_value: 10,
    }],
  });
  assertEquals(referralRewardEmail(asArrays), referralRewardEmail(reward()));
});

Deno.test("referral: an RLS-null parent / profile gives NO recipient; null tenant and expiry fall back", () => {
  assertEquals(referralRewardEmail(reward({ parents: null })).to, undefined);
  assertEquals(referralRewardEmail(reward({ parents: { profiles: null } })).to, undefined);
  const bare = referralRewardEmail(reward({ tenants: null, expires_at: null }));
  assertEquals(bare.data, {
    businessName: "Your coach",
    logoUrl: null,
    discountType: null,
    discountValue: null,
    invoiceDiscountType: null,
    invoiceDiscountValue: null,
    expiresOn: null,
  });
});

Deno.test("package: object and array embeds give the same parties and recipient", () => {
  const a = packageEmailParties(pkg());
  const b = packageEmailParties(pkg({
    parents: [{ profile_id: "prof-1", profiles: [{ full_name: "Pat Parent", email: "pat@example.test" }] }],
    tenants: [{ display_name: "Little Fins", logo_url: null }],
  }));
  assertEquals(a.to, "pat@example.test");
  const used = (p: typeof a) => ({ to: p.to, parentProfile: p.parentProfile, tenant: p.tenant, profileId: p.parent?.profile_id });
  assertEquals(used(b), used(a));
  assertEquals(a.parent?.profile_id, "prof-1");
});

Deno.test("package: an RLS-null parent or profile gives NO recipient", () => {
  const noParent = packageEmailParties(pkg({ parents: null }));
  assertEquals(noParent.to, undefined);
  assertEquals(noParent.parentProfile, undefined);
  assertEquals(packageEmailParties(pkg({ parents: { profile_id: "prof-1", profiles: null } })).to, undefined);
});

Deno.test("package: the email data — numbers coerced, pay URL from the token, nulls kept", () => {
  const { parentProfile, tenant } = packageEmailParties(pkg());
  assertEquals(packageEmailData(pkg(), parentProfile, tenant, "https://app.swimchapter.com"), {
    parentName: "Pat Parent",
    businessName: "Little Fins",
    logoUrl: null,
    packageName: "10-lesson pack",
    lessonCount: 10,
    ratePerLesson: 35,
    totalValue: 350,
    amountPayable: 320,
    discountAmount: 30,
    expiresOn: "2027-03-01",
    noExpiry: false,
    startDate: "2026-12-01",
    payUrl: "https://app.swimchapter.com/package/0123456789abcdef0123456789abcdef",
    childName: null,
  });
  const bare = pkg({ public_token: null, amount_payable: null, discount_amount: null, expires_on: null, start_date: null });
  const d = packageEmailData(bare, undefined, undefined, "https://app.swimchapter.com");
  assertEquals(
    [d.payUrl, d.amountPayable, d.discountAmount, d.expiresOn, d.startDate, d.parentName, d.businessName],
    [null, undefined, undefined, null, null, "there", "Your coach"],
  );
});

Deno.test("package: each type gets its own subject and HTML builder; anything else is a confirm", () => {
  const { parentProfile, tenant } = packageEmailParties(pkg());
  const data: PackageEmailData = packageEmailData(pkg(), parentProfile, tenant, "https://app.swimchapter.com");
  assertEquals(packageEmailContent("requested", data), { subject: buildRequestedSubject(data), html: buildRequestedHtml(data) });
  assertEquals(packageEmailContent("offered", data), { subject: buildOfferedSubject(data), html: buildOfferedHtml(data) });
  assertEquals(packageEmailContent("confirmed", data), { subject: buildConfirmedSubject(data), html: buildConfirmedHtml(data) });
});

Deno.test("package: a ONE-CHILD package names its child; object and array embeds agree", () => {
  const { parentProfile, tenant } = packageEmailParties(pkg());
  const obj = packageEmailData(pkg({ students: { full_name: "Ava Tan" } }), parentProfile, tenant, "https://app.swimchapter.com");
  const arr = packageEmailData(pkg({ students: [{ full_name: "Ava Tan" }] }), parentProfile, tenant, "https://app.swimchapter.com");
  assertEquals(obj.childName, "Ava Tan");
  assertEquals(arr.childName, "Ava Tan");
});

Deno.test("package: a shared package (null embed) or a blank name names NO child", () => {
  const { parentProfile, tenant } = packageEmailParties(pkg());
  for (const students of [null, undefined, [], { full_name: null }, { full_name: "   " }]) {
    const d = packageEmailData(pkg({ students }), parentProfile, tenant, "https://app.swimchapter.com");
    assertEquals(d.childName, null, JSON.stringify(students));
  }
});

Deno.test("confirmed: a package with no end date says so", () => {
  const row = pkg({ status: "active", expires_on: null, no_expiry: true });
  const { tenant, parentProfile } = packageEmailParties(row);
  const { html } = packageEmailContent("confirmed", packageEmailData(row, parentProfile, tenant, "https://app.test"));
  assertEquals(/Valid until<\/td>\s*<td[^>]*>No end date<\/td>/.test(html), true);
});

Deno.test("reward email: the invoice discount is named only while both switches are on", () => {
  const tenant = (reward().tenants as unknown) as Record<string, unknown>;
  const read = (over: Record<string, unknown>) => referralRewardEmail(reward({ tenants: {
    ...tenant, referral_enabled: true, referral_invoice_enabled: true, referral_invoice_discount_type: "amount", referral_invoice_discount_value: "15.00", ...over,
  } })).data;
  assertEquals([read({}).invoiceDiscountType, read({}).invoiceDiscountValue], ["amount", 15]);
  assertEquals(read({ referral_invoice_enabled: false }).invoiceDiscountType, null);
  assertEquals(read({ referral_enabled: false }).invoiceDiscountType, null);
});
