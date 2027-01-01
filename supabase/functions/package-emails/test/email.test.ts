
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import {
  sgDateOfStamp,
  authorizePackageEmail,
  buildConfirmedHtml,
  buildConfirmedSubject,
  buildOfferedHtml,
  buildOfferedSubject,
  buildReferralRewardHtml,
  buildReferralRewardSubject,
  buildRequestedHtml,
  buildRequestedSubject,
  formatDate,
  type ReferralRewardEmailData,
  sendPackageEmail,
  type PackageEmailData,
} from "../domain/email.ts";

const base: PackageEmailData = {
  parentName: "Mrs Tan",
  businessName: "Coastal Swim School",
  logoUrl: null,
  packageName: "10 Group Lessons",
  lessonCount: 10,
  ratePerLesson: 40,
  totalValue: 400,
  expiresOn: "2027-07-10",
};

Deno.test("requested: subject and body carry the business, amount and next step", () => {
  assertEquals(
    buildRequestedSubject(base),
    "Your Coastal Swim School package request — pay S$400.00 by PayNow"
  );
  const html = buildRequestedHtml(base);
  assertStringIncludes(html, "S$400.00");
  assertStringIncludes(html, "10 Group Lessons");
  assertStringIncludes(html, "PayNow");
  assertStringIncludes(html, "Coastal Swim School");
  assertStringIncludes(html, "Sent via SwimChapter");
});

Deno.test("offered: subject + body carry the terms, start date and pay link", () => {
  const d: PackageEmailData = {
    ...base,
    startDate: "2026-09-01",
    payUrl: "https://app.swimchapter.com/package/deadbeefdeadbeefdeadbeefdeadbeef",
  };
  assertEquals(
    buildOfferedSubject(d),
    "Your next Coastal Swim School swim package is ready to pay",
  );
  const html = buildOfferedHtml(d);
  assertStringIncludes(html, "S$400.00");
  assertStringIncludes(html, "1 Sept 2026");
  assertStringIncludes(
    html,
    "https://app.swimchapter.com/package/deadbeefdeadbeefdeadbeefdeadbeef",
  );
  assertStringIncludes(html, "Pay by PayNow");
});

Deno.test("authz: an OFFER email needs a real admin + an actual offer row", () => {
  const offer = {
    status: "pending",
    offeredBy: "admin-1",
    parentProfileId: "parent-1",
    tenantId: "t-1",
  };
  assert(authorizePackageEmail("offered", offer,
    { id: "admin-1", isAdminOfTenant: true, profileTenantId: "t-1" }));
  assert(!authorizePackageEmail("offered", offer,
    { id: "parent-1", isAdminOfTenant: false, profileTenantId: null }));
  assert(!authorizePackageEmail("offered", offer,
    { id: "coach-1", isAdminOfTenant: false, profileTenantId: "t-1" }));
  assert(!authorizePackageEmail("offered", { ...offer, offeredBy: null },
    { id: "admin-1", isAdminOfTenant: true, profileTenantId: "t-1" }));
  assert(!authorizePackageEmail("offered", { ...offer, status: "active" },
    { id: "admin-1", isAdminOfTenant: true, profileTenantId: "t-1" }));
});

Deno.test("authz: requested is the parent's own pending row; confirmed is the tenant admin", () => {
  const pkg = { status: "pending", offeredBy: null, parentProfileId: "parent-1", tenantId: "t-1" };
  assert(authorizePackageEmail("requested", pkg,
    { id: "parent-1", isAdminOfTenant: false, profileTenantId: null }));
  assert(!authorizePackageEmail("requested", pkg,
    { id: "someone-else", isAdminOfTenant: false, profileTenantId: null }));
  const active = { ...pkg, status: "active" };
  assert(authorizePackageEmail("confirmed", active,
    { id: "admin-1", isAdminOfTenant: true, profileTenantId: "t-1" }));
  assert(!authorizePackageEmail("confirmed", active,
    { id: "admin-1", isAdminOfTenant: true, profileTenantId: "t-OTHER" }));
});

Deno.test("confirmed: body carries the lesson count, value and expiry date", () => {
  assertEquals(
    buildConfirmedSubject(base),
    "Your Coastal Swim School package is active — 10 lessons"
  );
  const html = buildConfirmedHtml(base);
  assertStringIncludes(html, "10 × S$40.00");
  assertStringIncludes(html, "S$400.00");
  assertStringIncludes(html, "10 Jul 2027");
});

Deno.test("confirmed: a missing expiry renders no 'Valid until' row rather than a blank", () => {
  const html = buildConfirmedHtml({ ...base, expiresOn: null });
  assert(!html.includes("Valid until"));
});

Deno.test("HTML is escaped — a hostile business or package name cannot inject markup", () => {
  const html = buildRequestedHtml({
    ...base,
    businessName: `<script>alert(1)</script>`,
    packageName: `"quoted" & <b>bold</b>`,
  });
  assert(!html.includes("<script>"));
  assertStringIncludes(html, "&lt;script&gt;");
  assert(!html.includes("<b>bold</b>"));
});

Deno.test("referral_reward: carries the discount + business, NONE of the referee's package", () => {
  const d: ReferralRewardEmailData = {
    businessName: "Coastal Swim School",
    logoUrl: null,
    discountType: "percent",
    discountValue: 10,
    expiresOn: "2026-11-14",
  };
  assertEquals(
    buildReferralRewardSubject(d),
    "You've earned 10% off your next Coastal Swim School package",
  );
  const html = buildReferralRewardHtml(d);
  assertStringIncludes(html, "10% off");
  assertStringIncludes(html, "14 Nov 2026");
  assertStringIncludes(html, "Coastal Swim School");
  assert(!html.includes("10 Group Lessons"));
  assert(!html.includes("S$400.00"));
  assert(!html.includes("Pay by PayNow"));
  assert(!html.includes("/package/"));
});

Deno.test("referral_reward: a fixed-$ reward and a settings-less tenant both render", () => {
  const amt = buildReferralRewardHtml({
    businessName: "B", logoUrl: null, discountType: "amount", discountValue: 25, expiresOn: null,
  });
  assertStringIncludes(amt, "S$25.00 off");
  const none = buildReferralRewardSubject({
    businessName: "B", logoUrl: null, discountType: null, discountValue: null, expiresOn: null,
  });
  assertStringIncludes(none, "a discount off your next B package");
});

Deno.test("referral_reward: a school that also discounts invoices says both amounts", () => {
  const d = { businessName: "Coastal", discountType: "percent" as const, discountValue: 10, invoiceDiscountType: "amount" as const, invoiceDiscountValue: 15 };
  assertEquals(buildReferralRewardSubject(d), "You've earned a discount at Coastal");
  const text = buildReferralRewardHtml(d).replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
  assertStringIncludes(text, "has made their first payment");
  assertStringIncludes(text, "10% off your next package or S$15.00 off your next monthly invoice");
  const only = buildReferralRewardHtml({ ...d, discountType: null, discountValue: null }).replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
  assertStringIncludes(only, "you've earned S$15.00 off your next monthly invoice.");
  assertStringIncludes(text, "it waits for your next package");
  assertEquals(only.includes("next package"), false, only);
  assertStringIncludes(only, "it waits until they are used or have ended");
});

Deno.test("referral_reward authz: only an admin of the reward's tenant", () => {
  const r = { status: "", offeredBy: null, parentProfileId: null, tenantId: "t-1" };
  assert(authorizePackageEmail("referral_reward", r,
    { id: "admin-1", isAdminOfTenant: true, profileTenantId: "t-1" }));
  assert(!authorizePackageEmail("referral_reward", r,
    { id: "parent-1", isAdminOfTenant: false, profileTenantId: null }));
});

Deno.test("discounted offer/confirm show amount_payable + a discount line", () => {
  const d: PackageEmailData = {
    ...base, amountPayable: 360, discountAmount: 40,
    startDate: "2026-09-01",
    payUrl: "https://app.swimchapter.com/package/deadbeefdeadbeefdeadbeefdeadbeef",
  };
  const offered = buildOfferedHtml(d);
  assertStringIncludes(offered, "S$360.00");
  assertStringIncludes(offered, "Referral discount applied");
  const confirmed = buildConfirmedHtml(d);
  assertStringIncludes(confirmed, "You paid");
  assertStringIncludes(confirmed, "S$360.00");
});

Deno.test("formatDate never shifts across a timezone (string in, string out)", () => {
  assertEquals(formatDate("2027-01-01"), "1 Jan 2027");
  assertEquals(formatDate("2026-09-06"), "6 Sept 2026");
  assertEquals(formatDate("not-a-date"), "not-a-date");
});

Deno.test("sender is a logged NO-OP without a key — local and tests never send", async () => {
  const r = await sendPackageEmail({
    apiKey: undefined,
    to: "parent@example.com",
    subject: "x",
    html: "<p>x</p>",
    fromName: "Test",
  });
  assertEquals(r, { sent: false, reason: "RESEND_API_KEY not set" });
});

Deno.test("sender refuses quietly with no recipient", async () => {
  const r = await sendPackageEmail({
    apiKey: "re_fake",
    to: undefined,
    subject: "x",
    html: "<p>x</p>",
    fromName: "Test",
  });
  assertEquals(r, { sent: false, reason: "no recipient" });
});

Deno.test("sgDateOfStamp: an expiry at 06:30 SGT is that SGT day, not the UTC day before (the bug)", () => {
  assertEquals(sgDateOfStamp("2026-11-14T22:30:00+00:00"), "2026-11-15");
});
Deno.test("sgDateOfStamp: from 08:00 SGT on, the UTC and SGT dates agree; junk is null", () => {
  assertEquals(sgDateOfStamp("2026-11-15T00:00:00+00:00"), "2026-11-15");
  assertEquals(sgDateOfStamp("not a date"), null);
});


const BANNED_IN_EMAIL = ["var(", "display:flex", "display:grid", "<link", "@font-face", "@import", "<style"];

function assertEmailSafe(html: string, mustContain: string[]) {
  for (const s of mustContain) assertStringIncludes(html, s);
  for (const b of BANNED_IN_EMAIL) assert(!html.includes(b), `email must not contain ${b}`);
  const families = [...html.matchAll(/font-family:([^;"]+)/g)].map((m) => m[1]);
  assert(families.length > 0, "no font-family in the email");
  for (const f of families) {
    assert(f.startsWith("Geist,"), `font-family must start with Geist: ${f}`);
    assert(/sans-serif\s*$/.test(f), `font-family must end in a system fallback: ${f}`);
  }
  const header = html.slice(0, html.indexOf("<h1"));
  assert(!header.includes("SwimChapter"), "SwimChapter must not head a tenant's email");
}

Deno.test("package emails: every variant is email-safe and complete", () => {
  const payUrl = "https://app.swimchapter.com/package/deadbeefdeadbeefdeadbeefdeadbeef";
  const discounted: PackageEmailData = { ...base, discountAmount: 40, amountPayable: 360 };
  const withLogo: PackageEmailData = { ...base, logoUrl: "https://x.test/logo.png" };
  const cases: [string, string[]][] = [
    [buildRequestedHtml(base), ["S$400.00"]],
    [buildRequestedHtml(discounted), ["S$360.00", "S$40.00"]],
    [buildRequestedHtml(withLogo), ["S$400.00"]],
    [buildConfirmedHtml(base), ["S$400.00"]],
    [buildConfirmedHtml(discounted), ["S$360.00", "−S$40.00"]],
    [buildOfferedHtml({ ...base, startDate: "2026-09-01", payUrl }), ["S$400.00", `href="${payUrl}"`]],
    [buildOfferedHtml({ ...withLogo, payUrl }), ["S$400.00", `href="${payUrl}"`]],
    [buildReferralRewardHtml({ businessName: "Coastal Swim School", discountType: "amount", discountValue: 20 }), ["S$20.00"]],
    [buildReferralRewardHtml({ businessName: "Coastal Swim School", discountType: null, discountValue: null }), []],
  ];
  for (const [html, amounts] of cases) {
    assertEmailSafe(html, [...amounts, 'href="https://app.swimchapter.com"', "Coastal Swim School"]);
  }
});

const forAva: PackageEmailData = { ...base, childName: "Ava Tan" };

Deno.test("one-child package: every subject names the child", () => {
  assertEquals(
    buildRequestedSubject(forAva),
    "Your Coastal Swim School package request for Ava Tan — pay S$400.00 by PayNow",
  );
  assertEquals(
    buildConfirmedSubject(forAva),
    "Your Coastal Swim School package for Ava Tan is active — 10 lessons",
  );
  assertEquals(
    buildOfferedSubject(forAva),
    "Your next Coastal Swim School swim package for Ava Tan is ready to pay",
  );
});

Deno.test("one-child package: every body names the child after the package name", () => {
  for (const html of [buildRequestedHtml(forAva), buildConfirmedHtml(forAva), buildOfferedHtml(forAva)]) {
    assertStringIncludes(html, "<strong>10 Group Lessons</strong> for <strong>Ava Tan</strong>");
  }
});

Deno.test("shared package: no body says 'for' a child", () => {
  for (const d of [base, { ...base, childName: null }]) {
    for (const html of [buildRequestedHtml(d), buildConfirmedHtml(d), buildOfferedHtml(d)]) {
      assert(!html.includes("</strong> for <strong>"), "a shared package named a child");
    }
  }
});

Deno.test("the child's name is escaped in the body", () => {
  const html = buildConfirmedHtml({ ...base, childName: "<b>Ava</b> & co" });
  assertStringIncludes(html, "&lt;b&gt;Ava&lt;/b&gt; &amp; co");
  assert(!html.includes("<b>Ava</b>"));
});
