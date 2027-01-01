import { assert, assertEquals, assertObjectMatch, assertStringIncludes } from "jsr:@std/assert@1";
import { FAKE_URL, fakeBackend, type Fixture, SERVICE_KEY } from "./generate-invoices/test/fakeDb.ts";

type Handler = (req: Request) => Response | Promise<Response>;
type Rights = { ops?: string; billing?: string; packages?: string; platform?: boolean; mainOn?: string };
type Sent = { to: string | string[]; subject: string };

const ENV: Record<string, string> = {
  SUPABASE_URL: FAKE_URL,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
  CRON_SECRET: "cron-secret",
  RESEND_API_KEY: "re_test",
};

const handlers = new Map<string, Handler>();

async function handlerOf(name: string): Promise<Handler> {
  if (!handlers.has(name)) {
    const original = Deno.serve;
    Object.defineProperty(Deno, "serve", {
      configurable: true, writable: true, value: (h: Handler) => { handlers.set(name, h); },
    });
    try {
      await import(`./${name}/index.ts`);
    } finally {
      Object.defineProperty(Deno, "serve", { configurable: true, writable: true, value: original });
    }
  }
  return handlers.get(name)!;
}

async function call(
  name: string,
  req: { method?: string; path?: string; body?: unknown; token?: string; headers?: Record<string, string> },
  world: { tables?: Fixture; rpcs?: Parameters<typeof fakeBackend>[1]; people?: Record<string, Rights> } = {},
) {
  const people = world.people ?? {};
  const right = (token: string) => people[token] ?? {};
  const backend = fakeBackend(world.tables ?? {}, {
    session_tenant: ({ p_session_id }, token) => (token in people && p_session_id === "session-a" ? "tenant-a" : null),
    coach_is_main_on_session: ({ p_session_id }, token) => right(token).mainOn === p_session_id,
    is_platform_admin: (_args, token) => right(token).platform === true,
    has_admin_area: ({ p_tenant, p_area, p_level }, token) => {
      const held: Record<string, string | undefined> = {
        operations: right(token).ops, billing: right(token).billing, packages: right(token).packages,
      };
      return p_level === "edit" && held[String(p_area)] === p_tenant;
    },
    ...world.rpcs,
  }, Object.fromEntries(Object.keys(people).map((token) => [token, `profile-${token}`])));

  const sent: Sent[] = [];
  const originalFetch = globalThis.fetch;
  const originalEnv = Object.fromEntries(Object.keys(ENV).map((k) => [k, Deno.env.get(k)]));
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url) === "https://api.resend.com/emails") {
      sent.push(JSON.parse(init?.body as string));
      return Response.json({ id: "email-1" });
    }
    return await backend.respond(url, init);
  }) as typeof fetch;
  for (const [k, v] of Object.entries(ENV)) Deno.env.set(k, v);
  try {
    const handler = await handlerOf(name);
    const res = await handler(new Request(`http://edge.invalid/${name}${req.path ?? ""}`, {
      method: req.method ?? "POST",
      headers: { ...(req.token ? { Authorization: `Bearer ${req.token}` } : {}), ...req.headers },
      body: req.body === undefined ? undefined : typeof req.body === "string" ? req.body : JSON.stringify(req.body),
    }));
    const text = await res.text();
    return {
      status: res.status,
      body: text.startsWith("{") ? JSON.parse(text) : text,
      headers: res.headers,
      sent,
      tables: backend.tables,
      requests: backend.requests,
    };
  } finally {
    globalThis.fetch = originalFetch;
    for (const [k, v] of Object.entries(originalEnv)) v === undefined ? Deno.env.delete(k) : Deno.env.set(k, v);
  }
}

Deno.test("generate-invoices: refuses anyone without the password, before touching the database", async () => {
  const wrong: Record<string, string>[] = [
    {},
    { Authorization: "" },
    { Authorization: "Bearer " },
    { Authorization: "Bearer wrong" },
    { Authorization: "cron-secret" },
    { Authorization: `Bearer ${SERVICE_KEY}` },
  ];
  for (const headers of wrong) {
    const r = await call("generate-invoices", { headers, body: { mode: "manual" } });
    assertEquals([r.status, r.body, r.requests, r.sent], [401, "Unauthorized", [], []], JSON.stringify(headers));
  }
});

Deno.test("generate-invoices: with the password it runs, records a failed run and answers 500", async () => {
  const r = await call("generate-invoices", { token: "cron-secret", body: { mode: "auto", tenant_id: "tenant-a", billing_month: "2026-11" } }, {
    tables: { tenants: [], billing_runs: [] },
    rpcs: { app_now: () => "not a time" },
  });
  assertEquals(r.status, 500);
  assertStringIncludes(r.body.error, "could not read the database clock");
  assertEquals(r.tables.billing_runs.map((run) => run.tenant_id), ["tenant-a"], "the failed run is on record");
});

Deno.test("generate-invoices: with the password and no schools it bills nobody", async () => {
  const r = await call("generate-invoices", { token: "cron-secret", body: { mode: "auto" } }, {
    tables: { tenants: [], billing_runs: [] },
    rpcs: { app_now: () => new Date().toISOString() },
  });
  assertEquals([r.status, r.body.status, r.body.invoices_created], [200, "processed 0 tenant(s)", 0]);
});

Deno.test("generate-invoices: a resend needs a real invoice id", async () => {
  const resend = (id: unknown) =>
    call("generate-invoices", { token: "cron-secret", body: { resend_invoice_email: id } }, { tables: { invoices: [] } });
  for (const id of ["nope", 7, null]) assertEquals((await resend(id)).status, 400, String(id));
  const unknown = await resend("11111111-1111-1111-1111-111111111111");
  assertEquals([unknown.status, unknown.body], [200, { sent: false, reason: "not found" }]);
});

const PARENT = { profiles: { full_name: "Mrs Tan", email: "parent-a@x.test" } };
const SCHOOL = { display_name: "Coastal Swim", logo_url: null };

const NOTES: Fixture = {
  credit_notes: [{
    id: "note-a", reference_number: "CN-2026-0001", amount: 30, reason: null, status: "available",
    applied_to_invoice_id: null, tenant_id: "tenant-a", parent_id: "parent-a", invoice_item_id: "item-a",
    lesson_session_id: "session-a", student_name: "Wei Ling", email_sent_at: null,
    email_claimed_at: "2026-12-24T01:00:00Z", credit_note_email_state: "UNSENT",
    invoice_items: { class_title: "Sat Beginners", session_date: "2026-12-05" },
    parents: PARENT, tenants: SCHOOL,
  }],
  credit_applications: [],
  tenants: [{ id: "tenant-a", suspended_at: null }],
  parent_tenant_balances: [{ tenant_id: "tenant-a", parent_id: "parent-a", credit_balance: 30 }],
};

const STAFF: Record<string, Rights> = {
  "main-coach": { mainOn: "session-a" },
  "other-coach": { mainOn: "session-b" },
  "ops-a": { ops: "tenant-a" },
  "ops-b": { ops: "tenant-b" },
  "billing-a": { billing: "tenant-a" },
  "billing-b": { billing: "tenant-b" },
  "packages-a": { packages: "tenant-a" },
  "packages-b": { packages: "tenant-b" },
  platform: { platform: true },
  parent: {},
};

const creditNoteEmail = (token: string | undefined, body: unknown, tables = NOTES) =>
  call("credit-note-emails", { token, body }, {
    tables,
    people: STAFF,
    rpcs: {
      claim_credit_note_email: (claim) => {
        const byHand = typeof body === "object" && body !== null && "credit_note_id" in body;
        assertEquals(claim, { p_credit_note_id: "note-a", p_manual: byHand }, "only a resend may claim by hand");
        return [{ claimed_at: "2026-12-24T01:00:00Z", prior_state: "UNSENT", issued_at: "2026-12-24T00:00:00Z" }];
      },
    },
  });

async function whoGetsThrough(send: (token: string) => ReturnType<typeof call>): Promise<string[]> {
  const allowed: string[] = [];
  for (const token of Object.keys(STAFF)) {
    const r = await send(token);
    if (r.status === 200) {
      assertEquals(r.sent.map((e) => [e.to].flat()), [["parent-a@x.test"]], `${token} was let in, so one email goes out`);
      allowed.push(token);
    } else {
      assertEquals([r.status, r.body.reason, r.sent], [403, "not allowed", []], token);
    }
  }
  return allowed;
}

Deno.test("credit-note-emails: a marked lesson may be sent by its main coach, Operations, Billing or the platform admin", async () => {
  assertEquals(
    await whoGetsThrough((token) => creditNoteEmail(token, { lesson_session_id: "session-a" })),
    ["main-coach", "ops-a", "billing-a", "platform"],
  );
});

Deno.test("credit-note-emails: a resend of one note is for that school's Billing admin only", async () => {
  assertEquals(
    await whoGetsThrough((token) => creditNoteEmail(token, { credit_note_id: "note-a" })),
    ["billing-a"],
  );
});

Deno.test("credit-note-emails: signed out, malformed and unknown requests send nothing", async () => {
  const cases: [string | undefined, unknown, number][] = [
    [undefined, { lesson_session_id: "session-a" }, 401],
    ["forged", { credit_note_id: "note-a" }, 401],
    ["ops-a", {}, 400],
    ["ops-a", "not json", 400],
    ["ops-a", { lesson_session_id: 7 }, 400],
    ["ops-a", { lesson_session_id: "session-a", credit_note_id: "note-a" }, 400],
    ["ops-a", { lesson_session_id: "session-z" }, 404],
  ];
  for (const [token, body, status] of cases) {
    const r = await creditNoteEmail(token, body);
    assertEquals([r.status, r.sent], [status, []], `${token} ${JSON.stringify(body)}`);
  }
});

Deno.test("credit-note-emails: a suspended school sends nothing, even for its own admin", async () => {
  const suspended = { ...NOTES, tenants: [{ id: "tenant-a", suspended_at: "2026-12-01T00:00:00Z" }] };
  const r = await creditNoteEmail("ops-a", { lesson_session_id: "session-a" }, suspended);
  assertEquals([r.status, r.body, r.sent], [200, { sent: 0, reason: "tenant suspended" }, []]);
});

const packageRow = (over: Record<string, unknown>) => ({
  id: "package-a", status: "pending", name: "8 Lessons", lesson_count: 8, rate_per_lesson: 40, total_value: 320,
  amount_payable: 320, discount_amount: 0, expires_on: null, no_expiry: false, start_date: "2026-12-05",
  public_token: "a".repeat(32), offered_by: null, tenant_id: "tenant-a",
  parents: { profile_id: "profile-parent", ...PARENT }, tenants: SCHOOL, students: { full_name: "Wei Ling" },
  ...over,
});

const packageEmail = (token: string | undefined, body: unknown, over: Record<string, unknown> = {}, referralsOn = true) =>
  call("package-emails", { token, body }, {
    people: STAFF,
    tables: {
      parent_packages: [packageRow(over)],
      referral_rewards: [{
        id: "reward-a", kind: "referrer", referrals: { converted_invoice_id: "invoice-a" }, tenant_id: "tenant-a", parent_id: "parent-a", expires_at: null, parents: PARENT,
        tenants: { ...SCHOOL, referral_discount_type: "percent", referral_discount_value: 10, referral_enabled: referralsOn, referral_invoice_enabled: true, referral_invoice_discount_type: "amount", referral_invoice_discount_value: 15 },
      }],
      profiles: Object.keys(STAFF).map((token) => ({
        id: `profile-${token}`,
        tenant_id: token.endsWith("-a") || token === "main-coach" ? "tenant-a" : token.endsWith("-b") ? "tenant-b" : null,
      })),
    },
  });

Deno.test("package-emails: only the parent can announce their own request", async () => {
  assertEquals(
    await whoGetsThrough((token) => packageEmail(token, { type: "requested", package_id: "package-a" })),
    ["parent"],
  );
});

Deno.test("package-emails: an offer goes out from that school's Packages admin or the platform admin", async () => {
  assertEquals(
    await whoGetsThrough((token) =>
      packageEmail(token, { type: "offered", package_id: "package-a" }, { offered_by: "profile-packages-a" })
    ),
    ["packages-a", "platform"],
  );
});

Deno.test("package-emails: a confirmation goes out from that school's own staff", async () => {
  assertEquals(
    await whoGetsThrough((token) =>
      packageEmail(token, { type: "confirmed", package_id: "package-a" }, { status: "active" })
    ),
    ["main-coach", "ops-a", "billing-a", "packages-a"],
  );
});

Deno.test("package-emails: a referral reward goes out from that school's Packages admin or the platform admin", async () => {
  assertEquals(
    await whoGetsThrough((token) => packageEmail(token, { type: "referral_reward", reward_id: "reward-a" })),
    ["packages-a", "platform"],
  );
});

Deno.test("package-emails: a reward earned by paying an invoice goes out from that school's Billing admin or the platform admin", async () => {
  assertEquals(
    await whoGetsThrough((token) => packageEmail(token, { type: "referral_reward", invoice_id: "invoice-a" })),
    ["billing-a", "platform"],
  );
});

Deno.test("package-emails: an invoice that earned nobody a reward is not a failure", async () => {
  const r = await packageEmail("billing-a", { type: "referral_reward", invoice_id: "invoice-z" });
  assertEquals([r.status, r.body, r.sent], [200, { sent: false, reason: "no reward earned" }, []]);
});

Deno.test("package-emails: no reward email goes out once the school has turned referrals off", async () => {
  for (const [token, body] of [["packages-a", { reward_id: "reward-a" }], ["billing-a", { invoice_id: "invoice-a" }]] as const) {
    const r = await packageEmail(token, { type: "referral_reward", ...body }, {}, false);
    assertEquals([r.status, r.body, r.sent], [200, { sent: false, reason: "referrals are off" }, []]);
  }
});

Deno.test("package-emails: signed out, malformed and unknown requests send nothing", async () => {
  const cases: [string | undefined, unknown, number][] = [
    [undefined, { type: "requested", package_id: "package-a" }, 401],
    ["forged", { type: "requested", package_id: "package-a" }, 401],
    ["parent", { type: "something", package_id: "package-a" }, 400],
    ["parent", { type: "requested" }, 400],
    ["packages-a", { type: "referral_reward", package_id: "package-a" }, 400],
    ["parent", { type: "requested", package_id: "package-z" }, 404],
    ["packages-a", { type: "referral_reward", reward_id: "reward-z" }, 404],
  ];
  for (const [token, body, status] of cases) {
    const r = await packageEmail(token, body);
    assertEquals([r.status, r.sent], [status, []], `${token} ${JSON.stringify(body)}`);
  }
});

const TOKEN = "0123456789abcdef".repeat(2);
const withNeighbour = (row: Record<string, unknown>) => [
  row,
  { ...row, id: `${row.id}-neighbour`, public_token: "e".repeat(32), reference_number: "NEIGHBOUR" },
];
const PUBLIC: Record<string, { tables: Fixture; table: string; shown: Record<string, unknown> }> = {
  "public-invoice": {
    table: "invoices",
    shown: { reference: "INV-2026-0001", amount: 75, business_name: "Coastal Swim", paynow_mobile: "91234567", students: ["Wei", "Marcus"] },
    tables: {
      invoices: withNeighbour({
        id: "invoice-a", public_token: TOKEN, net_amount: 75, billing_month: "2026-12", status: "outstanding",
        paid_claimed_at: null, not_received_at: null, reference_number: "INV-2026-0001", due_date: "2027-01-15",
        is_overdue: false, tenants: { ...SCHOOL, paynow_uen: null, paynow_mobile: "91234567" }, invoice_items: [{ student_name: "Wei Ling" }, { student_name: "Marcus Ling" }],
      }),
    },
  },
  "public-package": {
    table: "parent_packages",
    shown: { reference: "PKG-2026-0001", amount: 320, business_name: "Coastal Swim", paynow_mobile: "91234567", package_name: "8 Lessons" },
    tables: {
      parent_packages: withNeighbour({
        ...packageRow({ public_token: TOKEN }), reference_number: "PKG-2026-0001", carried_over_start: null,
        validity_weeks: 8, paid_claimed_at: null, not_received_at: null,
        tenants: { ...SCHOOL, paynow_uen: null, paynow_mobile: "91234567", suspended_at: null },
      }),
    },
  },
};

for (const [name, { tables, table, shown }] of Object.entries(PUBLIC)) {
  let ip = 0;
  const from = () => ({ "x-forwarded-for": `10.0.0.${++ip}` });

  Deno.test(`${name}: the link's own token opens it, and nothing else does`, async () => {
    const ok = await call(name, { method: "GET", path: `?token=${TOKEN}`, headers: from() }, { tables });
    assertEquals(ok.status, 200);
    assertObjectMatch(ok.body, shown);
    const malformed = ["", "?token=", "?token=nope", `?token=${TOKEN.toUpperCase()}`];
    for (const path of [...malformed, `?token=${"f".repeat(32)}`]) {
      const r = await call(name, { method: "GET", path, headers: from() }, { tables });
      assertEquals([r.status, r.body], [404, { error: "not_found" }], path);
      assertEquals(r.requests.length, malformed.includes(path) ? 0 : 1, `${path}: a malformed token never reaches the database`);
    }
  });

  Deno.test(`${name}: "I have paid" needs the right token and action, and marks that one only`, async () => {
    const claim = (body: unknown) => call(name, { body, headers: from() }, { tables });
    const ok = await claim({ token: TOKEN, action: "claim" });
    assertEquals([ok.status, ok.body.ok], [200, true]);
    assert(ok.body.paid_claimed_at, "the claim is dated");
    assertEquals(ok.tables[table].map((row) => row.paid_claimed_at), [ok.body.paid_claimed_at, null]);
    for (const body of [{ token: TOKEN }, { token: TOKEN, action: "pay" }, { action: "claim" }, "not json"]) {
      const r = await claim(body);
      assertEquals([r.status, r.tables[table].map((row) => row.paid_claimed_at)], [404, [null, null]], JSON.stringify(body));
    }
  });

  Deno.test(`${name}: other methods are refused, and only our own site is named to the browser`, async () => {
    assertEquals((await call(name, { method: "DELETE", headers: from() }, { tables })).status, 405);
    const allowed = async (Origin: string) => {
      const r = await call(name, { method: "OPTIONS", headers: { Origin } }, { tables });
      assertEquals([r.status, r.requests], [204, []]);
      return r.headers.get("access-control-allow-origin");
    };
    for (const ours of ["https://app.swimchapter.com", "https://swimsync.sg", "https://www.swimsync.sg"]) assertEquals(await allowed(ours), ours);
    assertEquals(await allowed("https://evil.test"), "https://app.swimchapter.com");
  });

  Deno.test(`${name}: one address gets 30 tries a minute, and another address is not affected`, async () => {
    const guess = (address: string) =>
      call(name, { method: "GET", path: "?token=nope", headers: { "x-forwarded-for": `${address}, 1.1.1.1` } }, { tables });
    for (let i = 1; i <= 30; i++) assertEquals((await guess("10.9.9.9")).status, 404, `try ${i}`);
    assertEquals((await guess("10.9.9.9")).status, 429);
    assertEquals((await guess("10.9.9.8")).status, 404);
    const realNow = Date.now;
    try {
      Date.now = () => realNow() + 30_000;
      assertEquals((await guess("10.9.9.9")).status, 429, "still refused half a minute later");
      Date.now = () => realNow() + 61_000;
      assertEquals((await guess("10.9.9.9")).status, 404, "let back in after the minute");
    } finally {
      Date.now = realNow;
    }
  });
}
