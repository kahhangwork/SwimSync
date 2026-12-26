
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
  unreadable,
} from "./helpers.ts";


Deno.test("auto mode honours the auto_invoice_enabled switch", async () => {
  const s = await newScenario({ billing: monthEnded("2026-04") });
  try {
    const a = await s.addSession("2026-04-18"); await s.mark(a, "present");
    await s.db
      .from("tenants")
      .update({ auto_invoice_enabled: false })
      .eq("id", s.tenantId).throwOnError();

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "auto", billing_month: "2026-04", now: s.now });
    assertEquals(res.status, "auto_disabled");
    assertEquals(res.invoices_created, undefined);
    const inv = await getInvoice(s.db, s.parentId, "2026-04");
    assertEquals(inv, null);
  } finally {
    await s.teardown();
  }
});

Deno.test("a suspended tenant gets no invoicing — auto AND manual, even forced", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-05") });
  try {
    const j = await s.addSession("2026-04-03");
    await s.mark(j, "present");
    await s.completeMonth("2026-04");
    await s.db
      .from("tenants")
      .update({ suspended_at: new Date().toISOString() })
      .eq("id", s.tenantId).throwOnError();

    for (const args of [
      { mode: "auto" as const },
      { mode: "manual" as const, force: true },
    ]) {
      const res = await generateInvoices(s.db, {
        tenant_id: s.tenantId, billing_month: "2026-04", now: s.now, ...args });
      assertEquals(res.status, "tenant_suspended");
      assertEquals(res.invoices_created, undefined);
    }
    const inv = await getInvoice(s.db, s.parentId, "2026-04");
    assertEquals(inv, null);
  } finally {
    await s.teardown();
  }
});


Deno.test("run day: auto run before the configured day generates nothing", async () => {
  const s = await newScenario({ price: 30, enrolledAt: "2027-03-01" });
  try {
    const a = await s.addSession("2027-03-06"); await s.mark(a, "present");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "auto",
      billing_month: "2027-03",
      now: new Date("2027-04-03T02:00:00Z"),
    });

    assertEquals(res.status, "before_run_day");
    assertEquals(await getInvoice(s.db, s.parentId, "2027-03"), null);

    const { data: sealed } = await s.db
      .from("billing_periods")
      .select("billing_month")
      .eq("tenant_id", s.tenantId)
      .eq("billing_month", "2027-03")
      .maybeSingle();
    assertEquals(sealed, null);
  } finally {
    await s.teardown();
  }
});

Deno.test("run day: auto run on the configured day generates normally", async () => {
  const s = await newScenario({ price: 30, enrolledAt: "2027-04-01" });
  try {
    const a = await s.addSession("2027-04-03"); await s.mark(a, "present");
    await s.completeMonth("2027-04", undefined, new Date("2027-05-07T02:00:00Z"));

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "auto",
      billing_month: "2027-04",
      now: new Date("2027-05-07T02:00:00Z"),
    });

    assertEquals(res.invoices_created, 1);
    assertEquals((await getInvoice(s.db, s.parentId, "2027-04"))!.gross, 30);
  } finally {
    await s.teardown();
  }
});

Deno.test("run day: a MANUAL run before the day generates anyway", async () => {
  const s = await newScenario({ price: 30, enrolledAt: "2027-05-01" });
  try {
    const a = await s.addSession("2027-05-01"); await s.mark(a, "present");
    await s.completeMonth("2027-05", undefined, new Date("2027-06-01T02:00:00Z"));

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      billing_month: "2027-05",
      now: new Date("2027-06-01T02:00:00Z"),
    });

    assertEquals(res.invoices_created, 1);
    assertEquals((await getInvoice(s.db, s.parentId, "2027-05"))!.gross, 30);
  } finally {
    await s.teardown();
  }
});

Deno.test("run day: honours a changed setting, and SGT decides the day", async () => {
  const s = await newScenario({ price: 30, enrolledAt: "2027-06-01" });
  try {
    const a = await s.addSession("2027-06-05"); await s.mark(a, "present");
    await s.completeMonth("2027-06", undefined, new Date("2027-07-14T17:00:00Z"));
    await s.db
      .from("tenants")
      .update({ invoice_run_day: 15 })
      .eq("id", s.tenantId).throwOnError();

    const early = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "auto",
      billing_month: "2027-06",
      now: new Date("2027-07-14T02:00:00Z"),
    });
    assertEquals(early.status, "before_run_day");

    const due = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "auto",
      billing_month: "2027-06",
      now: new Date("2027-07-14T17:00:00Z"),
    });
    assertEquals(due.invoices_created, 1);
  } finally {
    await s.teardown();
  }
});


Deno.test("run day: reads the BUSINESS's run day — later than the global one", async () => {
  const s = await newScenario({ price: 30, enrolledAt: "2028-05-01" });
  const now = new Date("2028-06-10T02:00:00Z");
  try {
    const a = await s.addSession("2028-05-06"); await s.mark(a, "present");
    await s.completeMonth("2028-05", undefined, now);
    await s.db
      .from("tenants")
      .update({ invoice_run_day: 15 })
      .eq("id", s.tenantId).throwOnError();

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "auto",
      billing_month: "2028-05",
      now,
    });

    assertEquals(res.status, "before_run_day");
    assertEquals(await getInvoice(s.db, s.parentId, "2028-05"), null);
    const { data: sealed } = await s.db
      .from("billing_periods")
      .select("billing_month")
      .eq("tenant_id", s.tenantId)
      .eq("billing_month", "2028-05")
      .maybeSingle();
    assertEquals(sealed, null);
  } finally {
    await s.teardown();
  }
});

Deno.test("run day: reads the BUSINESS's run day — earlier than the global one", async () => {
  const s = await newScenario({ price: 30, enrolledAt: "2028-06-01" });
  const now = new Date("2028-07-05T02:00:00Z");
  try {
    const a = await s.addSession("2028-06-03"); await s.mark(a, "present");
    await s.completeMonth("2028-06", undefined, now);
    await s.db
      .from("tenants")
      .update({ invoice_run_day: 3 })
      .eq("id", s.tenantId).throwOnError();

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "auto",
      billing_month: "2028-06",
      now,
    });

    assertEquals(res.invoices_created, 1);
    assertEquals((await getInvoice(s.db, s.parentId, "2028-06"))!.gross, 30);
  } finally {
    await s.teardown();
  }
});

Deno.test("run day: auto run for an unreadable business skips, never defaults", async () => {
  const db = svc();
  const ghost = crypto.randomUUID();
  const res = await generateInvoices(db, {
    tenant_id: ghost,
    mode: "auto",
    billing_month: "2028-05",
    now: new Date("2028-06-20T02:00:00Z"),
  });

  assertEquals(res.status, "tenant_unreadable");
  const { data: sealed } = await db
    .from("billing_periods")
    .select("billing_month")
    .eq("tenant_id", ghost);
  assertEquals(sealed ?? [], []);
});

Deno.test("a forced manual run refuses a missing business", async () => {
  const res = await generateInvoices(svc(), {
    tenant_id: crypto.randomUUID(), mode: "manual", force: true,
    billing_month: "2026-05", now: monthEnded("2026-05").now,
  });
  assertEquals(res.status, "tenant_unreadable");
  assertStringIncludes(res.message ?? "", "Try again.");
});

Deno.test("a failed billing period read stops generation before an invoice is written", async () => {
  const month = "2026-05";
  const s = await newScenario({ price: 30, billing: monthEnded(month) });
  try {
    await s.mark(await s.addSession("2026-05-02"), "present");
    await s.completeMonth(month);
    const res = await generateInvoices(unreadable(s.db, "billing_periods"), {
      tenant_id: s.tenantId, mode: "manual", billing_month: month, now: s.now,
    });
    assertEquals(res.status, "tenant_unreadable");
    assertStringIncludes(res.message ?? "", "Could not check whether 2026-05 was already closed");
    assertStringIncludes(res.message ?? "", "Try again.");
    const forced = await generateInvoices(unreadable(s.db, "billing_periods"), {
      tenant_id: s.tenantId, mode: "manual", billing_month: month, now: s.now, force: true,
    });
    assertEquals(forced.status, "tenant_unreadable");
    assertStringIncludes(forced.message ?? "", "Could not check the months before 2026-05");
    assertStringIncludes(forced.message ?? "", "Try again.");
    assertEquals(await getInvoice(s.db, s.parentId, month), null);
    const { data } = await s.db.from("billing_periods").select("billing_month")
      .eq("tenant_id", s.tenantId).eq("billing_month", month).throwOnError();
    assertEquals(data, []);
  } finally {
    await s.teardown();
  }
});

Deno.test("an IN-PROGRESS month is refused outright, and nothing is sealed", async () => {
  const now = new Date("2026-01-15T02:00:00Z");
  const s = await newScenario({ price: 30, billing: monthEnded("2026-01") });
  try {
    for (const d of ["2026-01-03", "2026-01-10"]) {
      const id = await s.addSession(d);
      await s.mark(id, "present");
    }

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual", force: false, billing_month: "2026-01", now });

    assertEquals(res.status, "month_not_ended");
    assertEquals(await getInvoice(s.db, s.parentId, "2026-01"), null);

    const { data: period } = await s.db
      .from("billing_periods")
      .select("billing_month")
      .eq("billing_month", "2026-01")
      .eq("tenant_id", s.tenantId)
      .maybeSingle();
    assertEquals(period, null, "an in-progress month must never be sealed");
  } finally {
    await s.teardown();
  }
});


Deno.test("guard: the current month is refused, in BOTH modes and under force", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-05") });
  try {
    const mid = new Date("2027-05-15T02:00:00Z");
    for (const opts of [
      { mode: "manual", force: false },
      { mode: "manual", force: true },
      { mode: "auto", force: false },
      { mode: "auto", force: true },
    ]) {
      const res = await generateInvoices(s.db, {
        tenant_id: s.tenantId, billing_month: "2027-05", now: mid, ...opts,
      });
      assertEquals(
        res.status,
        "month_not_ended",
        `${opts.mode} force=${opts.force} should refuse an in-progress month`,
      );
      assertEquals(res.invoices_created, undefined);
    }
  } finally {
    await s.teardown();
  }
});

Deno.test("guard: a FUTURE month is refused", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-05") });
  try {
    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true,
      billing_month: "2028-01", now: new Date("2027-05-15T02:00:00Z"),
    });
    assertEquals(res.status, "month_not_ended");
  } finally {
    await s.teardown();
  }
});

Deno.test("guard: THE BOUNDARY — July is refused at 23:59 SGT on 31 Jul, allowed at 00:00 SGT on 1 Aug", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-07") });
  try {
    const a = await s.addSession("2026-07-04"); await s.mark(a, "present");
    await s.completeMonth("2026-07");

    const lastInstant = monthEnded("2026-07", { at: "not-yet-ended" });
    const before = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true,
      billing_month: "2026-07", now: lastInstant.now,
    });
    assertEquals(before.status, "month_not_ended", "23:59 SGT on 31 Jul is still July");

    const firstInstant = monthEnded("2026-07", { at: "first-instant" });
    const after = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true,
      billing_month: "2026-07", now: firstInstant.now,
    });
    assertEquals(after.invoices_created, 1, "00:00 SGT on 1 Aug must bill July");
    assertEquals((await getInvoice(s.db, s.parentId, "2026-07", s.tenantId))!.gross, 30);
  } finally {
    await s.teardown();
  }
});

Deno.test("guard: the year rollover — December is billable at 00:00 SGT on 1 January", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-12") });
  try {
    const a = await s.addSession("2026-12-05"); await s.mark(a, "present");
    await s.completeMonth("2026-12");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-12",
      now: monthEnded("2026-12", { at: "first-instant" }).now,
    });
    assertEquals(res.invoices_created, 1);
  } finally {
    await s.teardown();
  }
});
