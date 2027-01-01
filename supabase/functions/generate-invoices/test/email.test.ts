
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import {
  buildInvoiceEmailHtml,
  buildInvoiceEmailSubject,
  formatBillingMonth,
  formatSessionDate,
  money,
  type InvoiceEmailData,
  buildBlockedEmailHtml,
  blockedNoticeRecipients,
  settleActionFor,
  outcomeForStatus,
  invoiceIdempotencyKey,
  type SendOutcome,
} from "../domain/emailTemplates.ts";
import {
  sendInvoiceEmail,
  invoiceEmailsEnabled,
  resendGate,
  notifyGenerationBlocked,
  shouldRetryTenantEmails,
} from "../domain/emailDelivery.ts";
import type { EarlyReturnStatus } from "../types.ts";

const sample: InvoiceEmailData = {
  parentName: "Jane Tan",
  billingMonth: "2026-07",
  dueDate: "2026-11-26",
  gross: 75,
  credit: 0,
  net: 75,
  items: [
    { studentName: "Ethan Tan", sessionDate: "2026-07-12", classTitle: "SwimSafer L5", amount: 35 },
    { studentName: "Mia Tan", sessionDate: "2026-07-05", classTitle: "Beginners", amount: 40 },
  ],
};

Deno.test("formatBillingMonth: YYYY-MM → 'Month YYYY', passthrough on junk", () => {
  assertEquals(formatBillingMonth("2026-07"), "July 2026");
  assertEquals(formatBillingMonth("2026-01"), "January 2026");
  assertEquals(formatBillingMonth("nope"), "nope");
});

Deno.test("month names: all twelve, long in the subject and short on a lesson line", () => {
  const long = ["January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"];
  const short = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"];
  const month = (i: number) => `2026-${String(i + 1).padStart(2, "0")}`;
  assertEquals(long.map((_, i) => formatBillingMonth(month(i))), long.map((name) => `${name} 2026`));
  assertEquals(short.map((_, i) => formatSessionDate(`${month(i)}-05`)), short.map((name) => `5 ${name} 2026`));
});

Deno.test("formatSessionDate: no timezone drift, human format", () => {
  assertEquals(formatSessionDate("2026-07-12"), "12 Jul 2026");
  assertEquals(formatSessionDate("2026-12-01"), "1 Dec 2026");
  assertEquals(formatSessionDate("bad"), "bad");
});

Deno.test("money: 2dp SGD", () => {
  assertEquals(money(35), "S$35.00");
  assertEquals(money(0), "S$0.00");
});

Deno.test("email speed: with no limit set, or a useless one, emails go out at most two a second", async () => {
  await resendGate();
  for (const limit of [undefined, 0, -1]) {
    const from = Date.now();
    await resendGate(limit);
    const waited = Date.now() - from;
    assert(waited >= 490, `limit ${limit}: the next email waited ${waited} ms, not 500`);
  }
});

Deno.test("subject names the billing month", () => {
  assertEquals(buildInvoiceEmailSubject(sample), "Your SwimChapter invoice for July 2026");
});

Deno.test("html: contains parent, month, every line item, totals, pay prompt", () => {
  const html = buildInvoiceEmailHtml(sample);
  assertStringIncludes(html, "Jane Tan");
  assertStringIncludes(html, "July 2026");
  assertStringIncludes(html, "Ethan Tan");
  assertStringIncludes(html, "Mia Tan");
  assertStringIncludes(html, "SwimSafer L5");
  assertStringIncludes(html, "12 Jul 2026");
  assertStringIncludes(html, "5 Jul 2026");
  assertStringIncludes(html, "S$35.00");
  assertStringIncludes(html, "S$40.00");
  assertStringIncludes(html, "S$75.00");
  assertStringIncludes(html, "PayNow");
  assertStringIncludes(html, "View invoice in the app");
});

Deno.test("html: items are date-sorted (earliest first)", () => {
  const html = buildInvoiceEmailHtml(sample);
  assert(html.indexOf("5 Jul 2026") < html.indexOf("12 Jul 2026"));
});

Deno.test("html: a charged miss says so on its own line, and an attended lesson does not", () => {
  const html = buildInvoiceEmailHtml({ ...sample, items: [{ ...sample.items[0], missed: true }, sample.items[1]] });
  assertStringIncludes(html, "Ethan Tan · Missed without notice");
  assertEquals(html.split("Missed without notice").length, 2);
});

Deno.test("html: net=0 shows 'fully covered by credit', no PayNow prompt", () => {
  const covered: InvoiceEmailData = { ...sample, gross: 75, credit: 75, net: 0 };
  const html = buildInvoiceEmailHtml(covered);
  assertStringIncludes(html, "fully covered by your credit balance");
  assert(!html.includes("PayNow"));
  assertStringIncludes(html, "Credit applied");
});

Deno.test("html: a referral discount has its own line, and only when there is one", () => {
  const html = buildInvoiceEmailHtml({ ...sample, referralDiscount: 20, net: 55 });
  assertStringIncludes(html, "Referral discount");
  assertStringIncludes(html, "−S$20.00");
  assert(!buildInvoiceEmailHtml(sample).includes("Referral discount"));
});

Deno.test("html: a fully covered invoice names everything that covered it", () => {
  const said = (over: Partial<InvoiceEmailData>) => /fully covered by ([^<]*)</.exec(buildInvoiceEmailHtml({ ...sample, credit: 0, net: 0, ...over }))?.[1];
  assertEquals(said({ referralDiscount: 75 }), "your referral discount");
  assertEquals(said({ referralDiscount: 20, credit: 55 }), "your referral discount and credit balance");
  assertEquals(said({ packageApplied: 20, credit: 55 }), "your lesson package and credit balance");
  assertEquals(said({ packageApplied: 10, referralDiscount: 10, credit: 55 }), "your lesson package, referral discount and credit balance");
});

Deno.test("html: a payable invoice says 'Please pay by <due date>'", () => {
  const html = buildInvoiceEmailHtml({ ...sample, dueDate: "2026-11-26" });
  assertStringIncludes(html, "Please pay by");
  assertStringIncludes(html, ">26 Nov 2026</strong>");
});

Deno.test("html: a fully-covered invoice carries no 'Please pay by'", () => {
  const html = buildInvoiceEmailHtml({ ...sample, gross: 75, credit: 75, net: 0, dueDate: "2026-11-26" });
  assert(!html.includes("Please pay by"), "nothing to pay → no due date");
  assert(!html.includes("26 Nov 2026"));
});

Deno.test("html: a malformed due date prints raw and does not throw", () => {
  const html = buildInvoiceEmailHtml({ ...sample, dueDate: "soon<b>" });
  assertStringIncludes(html, "Please pay by");
  assertStringIncludes(html, "soon&lt;b&gt;");
});

Deno.test("html: a folded debit renders a +Adjustment line and the total reconciles", () => {
  const withDebit: InvoiceEmailData = {
    ...sample, gross: 40, credit: 0, balanceAdjustment: 30, net: 70,
    items: [{ studentName: "Ethan Tan", sessionDate: "2026-07-12", classTitle: "SwimSafer L5", amount: 40 }],
  };
  const html = buildInvoiceEmailHtml(withDebit);
  assertStringIncludes(html, "Adjustment from a prior invoice");
  assertStringIncludes(html, "+S$30.00");
  assertStringIncludes(html, "S$70.00");
});

Deno.test("html: no adjustment line when there is no debit", () => {
  const html = buildInvoiceEmailHtml(sample);
  assert(!html.includes("Adjustment from a prior invoice"));
});

Deno.test("html: escapes HTML in dynamic fields", () => {
  const evil = buildInvoiceEmailHtml({
    ...sample,
    parentName: "<script>x</script>",
  });
  assert(!evil.includes("<script>x</script>"));
  assertStringIncludes(evil, "&lt;script&gt;");
});

Deno.test("sendInvoiceEmail: no api key → no send, no fetch", async () => {
  let fetchCalled = false;
  const orig = globalThis.fetch;
  globalThis.fetch = (() => {
    fetchCalled = true;
    return Promise.resolve(new Response("", { status: 200 }));
  }) as typeof fetch;
  try {
    const r = await sendInvoiceEmail({ ...sample, apiKey: undefined, to: "a@b.com" });
    assertEquals(r.sent, false);
    assertEquals(r.reason, "no_api_key");
    assertEquals(fetchCalled, false);
  } finally {
    globalThis.fetch = orig;
  }
});

Deno.test("sendInvoiceEmail: no recipient → no send", async () => {
  const r = await sendInvoiceEmail({ ...sample, apiKey: "re_x", to: null });
  assertEquals(r.sent, false);
  assertEquals(r.reason, "no_recipient");
});

Deno.test("sendInvoiceEmail: success posts to Resend with correct payload", async () => {
  let called = false;
  let capturedUrl = "";
  let capturedInit: RequestInit = {};
  const orig = globalThis.fetch;
  globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
    called = true;
    capturedUrl = String(url);
    capturedInit = init ?? {};
    return Promise.resolve(new Response(JSON.stringify({ id: "e1" }), { status: 200 }));
  }) as typeof fetch;
  try {
    const r = await sendInvoiceEmail({ ...sample, apiKey: "re_test", to: "jane@x.com" });
    assertEquals(r.sent, true);
    assert(called, "fetch should have been called");
    assertEquals(capturedUrl, "https://api.resend.com/emails");
    const headers = capturedInit.headers as Record<string, string>;
    assertEquals(headers["Authorization"], "Bearer re_test");
    const body = JSON.parse(capturedInit.body as string);
    assertEquals(body.to, "jane@x.com");
    assertEquals(body.from, "SwimChapter <noreply@swimchapter.com>");
    assertStringIncludes(body.subject, "July 2026");
    assertStringIncludes(body.html, "Jane Tan");
  } finally {
    globalThis.fetch = orig;
  }
});

Deno.test("sendInvoiceEmail: non-2xx → not sent, reason carries status", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = (() =>
    Promise.resolve(new Response("bad key", { status: 401 }))) as typeof fetch;
  try {
    const r = await sendInvoiceEmail({ ...sample, apiKey: "re_x", to: "a@b.com" });
    assertEquals(r.sent, false);
    assertStringIncludes(r.reason ?? "", "resend_401");
  } finally {
    globalThis.fetch = orig;
  }
});

Deno.test("sendInvoiceEmail: fetch throws → caught, not sent", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = (() => Promise.reject(new Error("network down"))) as typeof fetch;
  try {
    const r = await sendInvoiceEmail({ ...sample, apiKey: "re_x", to: "a@b.com" });
    assertEquals(r.sent, false);
    assertEquals(r.outcome, "threw");
    assertStringIncludes(r.reason ?? "", "fetch_error");
  } finally {
    globalThis.fetch = orig;
  }
});


Deno.test("settleActionFor: the settle table, every outcome decided", () => {
  assertEquals(settleActionFor("ok"), "sent");
  assertEquals(settleActionFor("key_reused"), "sent");
  assertEquals(settleActionFor("no_api_key"), "release");
  assertEquals(settleActionFor("no_recipient"), "release");
  assertEquals(settleActionFor("rejected"), "release");
  assertEquals(settleActionFor("server_error"), "keep");
  assertEquals(settleActionFor("threw"), "keep");
  assertEquals(settleActionFor("key_in_flight"), "keep");
});

Deno.test("outcomeForStatus: the two idempotency 409s are told apart by name", () => {
  const body = (name: string) => JSON.stringify({ statusCode: 409, name, message: "m" });
  assertEquals(outcomeForStatus(409, body("invalid_idempotent_request")), "key_reused");
  assertEquals(outcomeForStatus(409, body("concurrent_idempotent_requests")), "key_in_flight");
  assertEquals(outcomeForStatus(409, body("something_else")), "rejected");
  assertEquals(outcomeForStatus(409, "not json"), "rejected");
  assertEquals(outcomeForStatus(422, body("validation_error")), "rejected");
  assertEquals(outcomeForStatus(400, body("invalid_idempotency_key")), "rejected");
  assertEquals(outcomeForStatus(500, ""), "server_error");
  assertEquals(outcomeForStatus(503, "x"), "server_error");
});

Deno.test("sendInvoiceEmail: a 409 invalid_idempotent_request reports SENT", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = (() =>
    Promise.resolve(new Response(
      JSON.stringify({ statusCode: 409, name: "invalid_idempotent_request", message: "m" }),
      { status: 409 },
    ))) as typeof fetch;
  try {
    const r = await sendInvoiceEmail({ ...sample, apiKey: "re_x", to: "a@b.com", idempotencyKey: "invoice/x" });
    assertEquals(r.outcome, "key_reused");
    assertEquals(r.sent, true, "the key was already accepted — the email went out");
  } finally {
    globalThis.fetch = orig;
  }
});

Deno.test("sendInvoiceEmail: sends the Idempotency-Key header when given one", async () => {
  const orig = globalThis.fetch;
  let headers: Record<string, string> = {};
  globalThis.fetch = ((_u: string | URL | Request, init?: RequestInit) => {
    headers = (init?.headers ?? {}) as Record<string, string>;
    return Promise.resolve(new Response("{}", { status: 200 }));
  }) as typeof fetch;
  try {
    await sendInvoiceEmail({ ...sample, apiKey: "re_x", to: "a@b.com", idempotencyKey: "invoice/abc" });
    assertEquals(headers["Idempotency-Key"], "invoice/abc");
  } finally {
    globalThis.fetch = orig;
  }
});

Deno.test("invoiceIdempotencyKey: one key per invoice, for every attempt", () => {
  assertEquals(invoiceIdempotencyKey("i1"), "invoice/i1");
  assertEquals(invoiceIdempotencyKey("i2"), "invoice/i2");
});

Deno.test("SendOutcome: every outcome has a settle action", () => {
  const all: SendOutcome[] = [
    "ok", "no_api_key", "no_recipient", "rejected", "key_reused", "key_in_flight", "server_error", "threw",
  ];
  for (const o of all) {
    assert(["sent", "release", "keep"].includes(settleActionFor(o)), `outcome ${o} undecided`);
  }
});


Deno.test("buildBlockedEmailHtml: names each lesson, escapes class titles", () => {
  const html = buildBlockedEmailHtml("2026-07", [
    { class_title: "Sat <b>Beginners</b>", session_date: "2026-07-11", unmarked_student_count: 2 },
    { class_title: "Sun Advanced", session_date: "2026-07-12", unmarked_student_count: 1 },
  ]);
  assertStringIncludes(html, "July 2026");
  assertStringIncludes(html, "Sun Advanced");
  assertStringIncludes(html, "(2 students)");
  assertStringIncludes(html, "(1 student)");
  assert(!html.includes("<b>Beginners</b>"), "class title must be escaped");
});

Deno.test("notifyGenerationBlocked: no key or nothing blocking = no send", async () => {
  const fake = {} as never;
  assertEquals(
    (await notifyGenerationBlocked(fake, "2026-07", [
      { class_title: "A", session_date: "2026-07-04", unmarked_student_count: 1 },
    ], {})).notified,
    0
  );
  assertEquals(
    (await notifyGenerationBlocked(fake, "2026-07", [], { apiKey: "re_x" })).notified,
    0
  );
});

Deno.test("invoice email is branded as the BUSINESS, not SwimChapter", () => {
  const data = {
    parentName: "Alice",
    businessName: "Rivervale Swim Academy",
    billingMonth: "2026-09",
    dueDate: "2026-11-26",
    gross: 60,
    credit: 0,
    net: 60,
    items: [
      { studentName: "Kid", sessionDate: "2026-09-05", classTitle: "Sat Beg", amount: 60 },
    ],
  };

  assertStringIncludes(
    buildInvoiceEmailSubject(data),
    "Your Rivervale Swim Academy invoice"
  );

  const html = buildInvoiceEmailHtml(data);
  assertStringIncludes(html, "Rivervale Swim Academy");
  assertStringIncludes(html, "sent via SwimChapter");
});

Deno.test("invoice email falls back to SwimChapter when no business is known", () => {
  const data = {
    parentName: "Alice",
    billingMonth: "2026-09",
    dueDate: "2026-11-26",
    gross: 10,
    credit: 0,
    net: 10,
    items: [
      { studentName: "Kid", sessionDate: "2026-09-05", classTitle: "C", amount: 10 },
    ],
  };
  assertStringIncludes(buildInvoiceEmailSubject(data), "Your SwimChapter invoice");
  const html = buildInvoiceEmailHtml(data);
  assert(!html.includes("undefined"), "no undefined leaked into the email");
});

Deno.test("a business logo renders as an image, and its URL is escaped", () => {
  const html = buildInvoiceEmailHtml({
    parentName: "A",
    businessName: 'Evil "Swim"',
    logoUrl: 'https://x.test/l.png?a="b',
    billingMonth: "2026-09",
    dueDate: "2026-11-26",
    gross: 10, credit: 0, net: 10,
    items: [{ studentName: "K", sessionDate: "2026-09-05", classTitle: "C", amount: 10 }],
  });
  assertStringIncludes(html, "<img src=");
  assert(!html.includes('?a="b'), "logo URL must be escaped, not raw");
  assert(!html.includes('Evil "Swim"'), "business name must be escaped");
});


Deno.test("invoiceEmailsEnabled: unset keeps invoice emails ON (today's behaviour)", () => {
  assertEquals(invoiceEmailsEnabled(undefined), true);
  assertEquals(invoiceEmailsEnabled(""), true);
});

Deno.test("invoiceEmailsEnabled: 'off' (any case, padded) turns them OFF", () => {
  assertEquals(invoiceEmailsEnabled("off"), false);
  assertEquals(invoiceEmailsEnabled("OFF"), false);
  assertEquals(invoiceEmailsEnabled(" off\n"), false);
});

Deno.test("invoiceEmailsEnabled: any other value — incl. a typo — keeps them ON", () => {
  for (const v of ["on", "of", "0", "false", "disabled", "offf"]) {
    assertEquals(invoiceEmailsEnabled(v), true, v);
  }
});


Deno.test("shouldRetryTenantEmails: suspended tenant never gets a retry", () => {
  assertEquals(shouldRetryTenantEmails("tenant_suspended", true), false);
  assertEquals(shouldRetryTenantEmails("tenant_suspended", false), false);
});

Deno.test("shouldRetryTenantEmails: an UNREADABLE tenant never gets a retry", () => {
  assertEquals(shouldRetryTenantEmails("tenant_unreadable", false), false);
  assertEquals(shouldRetryTenantEmails("tenant_unreadable", true), false);
});

Deno.test("shouldRetryTenantEmails: package_mode_unreadable never gets a retry (Wave 6)", () => {
  assertEquals(shouldRetryTenantEmails("package_mode_unreadable", false), false);
  assertEquals(shouldRetryTenantEmails("package_mode_unreadable", true), false);
});

const RETRY_DECISION: Record<EarlyReturnStatus, { auto: boolean; manual: boolean }> = {
  before_run_day: { auto: true, manual: true },
  auto_disabled: { auto: false, manual: true },
  tenant_suspended: { auto: false, manual: false },
  month_not_ended: { auto: true, manual: true },
  already_complete: { auto: true, manual: true },
  tenant_unreadable: { auto: false, manual: false },
  package_mode_unreadable: { auto: false, manual: false },
  missed_lessons_unreadable: { auto: false, manual: false },
  earlier_month_unbilled: { auto: true, manual: true },
  incomplete_attendance: { auto: true, manual: true },
  class_without_price: { auto: true, manual: true },
};

Deno.test("shouldRetryTenantEmails: every early-return status has a decided retry (§7.266)", () => {
  for (const [status, d] of Object.entries(RETRY_DECISION)) {
    assertEquals(shouldRetryTenantEmails(status, false), d.auto, `${status} on an automatic run`);
    assertEquals(shouldRetryTenantEmails(status, true), d.manual, `${status} on a manual run`);
  }
});

Deno.test("shouldRetryTenantEmails: auto-disabled skipped on auto, allowed on manual", () => {
  assertEquals(shouldRetryTenantEmails("auto_disabled", false), false);
  assertEquals(shouldRetryTenantEmails("auto_disabled", true), true);
});

Deno.test("shouldRetryTenantEmails: normal statuses always retry", () => {
  for (const st of ["complete", "already_complete", "incomplete_attendance", "invoice_write_failed", undefined]) {
    assertEquals(shouldRetryTenantEmails(st, false), true);
    assertEquals(shouldRetryTenantEmails(st, true), true);
  }
});

Deno.test("blockedNoticeRecipients: coaches, platform, owner and operations:edit admins only (X4)", () => {
  const c = (id: string, role: string, admin_role_id: string | null = null, email: string | null = `${id}@x.test`) =>
    ({ id, email, role, tenant_id: "t1", admin_role_id });
  const got = blockedNoticeRecipients(
    [
      c("coach", "coach"),
      c("platform", "platform_admin"),
      c("owner", "tenant_admin"),
      c("ops", "tenant_admin", "role-ops-edit"),
      c("money", "tenant_admin", "role-billing-only"),
      c("parent", "parent"),
      c("nomail", "coach", null, null),
    ],
    new Set(["owner"]),
    new Set(["role-ops-edit"]),
  ).map((r) => r.id);
  assertEquals(got, ["coach", "platform", "owner", "ops"]);
});

Deno.test("formatSessionDate writes September as Sept; formatBillingMonth keeps the long name", () => {
  assertEquals(formatSessionDate("2026-09-06"), "6 Sept 2026");
  assertEquals(formatSessionDate("2026-08-06"), "6 Aug 2026");
  assertEquals(formatBillingMonth("2026-09"), "September 2026");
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
}

Deno.test("invoice email: every variant is email-safe and complete", () => {
  const appUrl = "https://app.swimchapter.com";
  const base: InvoiceEmailData = { ...sample, businessName: "Rivervale Swim Academy", appUrl };
  const variants: [string, InvoiceEmailData, string][] = [
    ["plain", base, "S$75.00"],
    ["with logo", { ...base, logoUrl: "https://x.test/logo.png" }, "S$75.00"],
    ["with credit (fully covered)", { ...base, credit: 75, net: 0 }, "S$0.00"],
    ["with package", { ...base, packageApplied: 35, net: 40 }, "S$40.00"],
    ["with adjustment", { ...base, balanceAdjustment: 30, net: 105 }, "S$105.00"],
    ["zero lines", { ...base, items: [], gross: 0, net: 0 }, "S$0.00"],
  ];
  for (const [name, data, amount] of variants) {
    const html = buildInvoiceEmailHtml(data);
    assertEmailSafe(html, [amount, `href="${appUrl}"`, "Rivervale Swim Academy"]);
    const header = html.slice(0, html.indexOf("<h1"));
    assert(!header.includes("SwimChapter"), `${name}: SwimChapter must not head a tenant's invoice`);
  }
});

Deno.test("blocked-billing notice is email-safe", () => {
  const html = buildBlockedEmailHtml("2026-09", [
    { class_title: "Sat Beg", session_date: "2026-09-05", unmarked_student_count: 2 },
  ]);
  assertEmailSafe(html, ["Sept 2026", "Sat Beg"]);
});
