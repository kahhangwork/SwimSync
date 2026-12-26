import { assert, assertEquals } from "jsr:@std/assert@1";
import { generateInvoices } from "../../functions/generate-invoices/core.ts";
import {
  checkInvariants,
  monthEnded,
  newScenario,
  type Scenario,
} from "../../functions/generate-invoices/test/helpers.ts";

const supplied = Deno.env.get("FAMILY_SEED");
const fresh = supplied === undefined ? crypto.getRandomValues(new Uint32Array(1))[0] : Number(supplied);
assert(
  supplied === undefined || (/^\d+$/.test(supplied) && fresh <= 0xffffffff),
  "FAMILY_SEED must be an unsigned 32-bit integer",
);
assert(/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(Deno.env.get("SUPABASE_URL") ?? ""));

const months = ["2026-09", "2026-10", "2026-11"];
const saturdays = [["05", "12", "19", "26"], ["03", "10", "17", "24", "31"], ["07", "14", "21", "28"]];
const sundays = [["06", "13", "20", "27"], ["04", "11", "18", "25"], ["01", "08", "15", "22", "29"]];

type Event =
  | "present"
  | "miss"
  | "notice"
  | "rain"
  | "waive"
  | "correct"
  | "waiveThenCorrect"
  | "waiveAfterBill"
  | "rainAfterBill";
type Family = {
  name: string;
  pack?: { lessons: number; dated?: boolean; renew?: boolean };
  second?: "sibling" | "same child";
  midMonth?: boolean;
  events: [Event[], Event[], Event[]];
  extra: [Event[], Event[], Event[]];
};

const families: Family[] = [
  {
    name: "monthly",
    events: [["waiveAfterBill", "rain"], ["waive", "correct"], ["notice", "miss", "waiveThenCorrect"]],
    extra: [["miss", "notice"], ["rain", "notice"], []],
  },
  {
    name: "dated package extended then renewed",
    pack: { lessons: 6, dated: true, renew: true },
    events: [["rain", "miss"], ["miss"], ["correct"]],
    extra: [[], [], ["miss", "rain", "notice"]],
  },
  {
    name: "open package renewed",
    pack: { lessons: 8, renew: true },
    events: [["waive"], ["miss", "correct"], ["waive", "notice"]],
    extra: [["miss", "correct"], ["miss"], ["miss", "rain", "correct"]],
  },
  {
    name: "siblings sharing",
    pack: { lessons: 24 },
    second: "sibling",
    events: [["waive", "notice"], ["rain", "miss"], ["correct", "waive"]],
    extra: [["correct", "miss"], ["notice", "waive"], ["miss", "rain"]],
  },
  {
    name: "one child in two classes",
    second: "same child",
    events: [["waive", "rain"], ["waiveAfterBill", "notice"], ["waive", "correct"]],
    extra: [["notice", "correct"], ["miss", "rain"], ["notice", "rain", "miss"]],
  },
  {
    name: "mid-month join, charging off",
    midMonth: true,
    events: [["miss"], ["rainAfterBill"], ["miss", "rain"]],
    extra: [[], ["miss", "rain"], []],
  },
];

type Run = { seed: number; variable: boolean };
function calendar(f: Family, s: Scenario, run: Run) {
  let state = run.variable ? (run.seed ^ Math.imul(families.indexOf(f) + 1, 2654435761)) >>> 0 : run.seed;
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  }
  return months.map((month, i) => {
    const slots = saturdays[i].filter((day) => !f.midMonth || i !== 0 || day >= "15")
      .map((day) => ({ date: month + "-" + day, group: s.classId, child: s.studentId }));
    if (f.second) {
      for (const day of sundays[i]) {
        slots.push({
          date: month + "-" + day,
          group: s.classId2!,
          child: f.second === "sibling" ? s.studentId2! : s.studentId,
        });
      }
    }
    const events = [...f.events[i]];
    if (reviewing && f.second === "sibling" && i === 0) events.push("waiveThenCorrect");
    if (run.variable) {
      if (f.second && random() < 0.5) {
        const optional = events.findIndex((e) => e === "waive" || e === "correct" || e === "waiveAfterBill");
        if (optional >= 0) events.splice(optional, 1);
      }
      const choices = f.extra[i];
      if (choices.length && random() < 0.55) events.push(choices[Math.floor(random() * choices.length)]);
    }
    assert(events.length <= slots.length);
    while (events.length < slots.length) events.push("present");
    for (let j = events.length - 1; j > 0; j--) {
      const k = Math.floor(random() * (j + 1));
      [events[j], events[k]] = [events[k], events[j]];
    }
    return slots.map((slot, j) => ({ ...slot, event: events[j], session: crypto.randomUUID() }))
      .sort((a, b) => a.date.localeCompare(b.date));
  });
}

type Lesson = ReturnType<typeof calendar>[number][number];

async function sql(statement: string) {
  const { success, stderr, stdout } = await new Deno.Command("docker", {
    args: [
      "exec",
      Deno.env.get("DB_CONTAINER")!,
      "psql",
      "-XAtq",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-c",
      statement,
    ],
  }).output();
  if (!success) throw new Error(new TextDecoder().decode(stderr));
  return new TextDecoder().decode(stdout).trim();
}

async function setup(s: Scenario, owner: string, f: Family) {
  await sql(`
    INSERT INTO auth.users(id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
    VALUES ('${owner}', 'pilot-${s.tag}@test.local', 'authenticated', 'authenticated', '{"provider":"email"}',
            '{"full_name":"Pilot Owner","role":"tenant_admin","tenant_id":"${s.tenantId}"}');
    INSERT INTO parent_tenants(parent_id, tenant_id) VALUES ('${s.parentId}', '${s.tenantId}') ON CONFLICT DO NOTHING;
    UPDATE tenants SET owner_profile_id = '${owner}' WHERE id = '${s.tenantId}';
    ${
    f.midMonth ? "" : `INSERT INTO absence_charge_terms(tenant_id,enabled,notice_hours,changed_at,changed_by)
      VALUES ('${s.tenantId}',true,4,'2026-08-01 10:00+08','${owner}');`
  }
  `);
  if (f.second === "same child") {
    await s.db.from("student_class_enrolments").delete().eq("student_id", s.studentId2!).throwOnError();
    await s.db.from("student_class_enrolments").insert({
      student_id: s.studentId,
      class_id: s.classId2,
      enrolled_at: "2026-09-01",
      is_active: true,
    }).throwOnError();
  }
}

async function removeFamilyData(s: Scenario, owner: string) {
  await sql(`
    DELETE FROM private.lesson_waivers WHERE tenant_id = '${s.tenantId}';
    DELETE FROM private.billing_review WHERE school = '${s.tenantId}';
    DELETE FROM absence_charge_terms WHERE tenant_id = '${s.tenantId}';
    DELETE FROM absence_notices WHERE tenant_id = '${s.tenantId}';
    DELETE FROM package_applications WHERE reversed_by = '${owner}';
    DELETE FROM package_extension_events WHERE created_by = '${owner}';
    DELETE FROM absence_decisions WHERE tenant_id = '${s.tenantId}';
    DELETE FROM audit_log WHERE tenant_id = '${s.tenantId}';
    UPDATE tenants SET owner_profile_id = NULL WHERE id = '${s.tenantId}';
    DELETE FROM auth.users WHERE id = '${owner}';
  `);
}

function asUser(profile: string, statement: string) {
  return `SET LOCAL request.jwt.claims = '{"sub":"${profile}","role":"authenticated"}';
          SET LOCAL ROLE authenticated; ${statement}; RESET ROLE; SET LOCAL request.jwt.claims = '{}';`;
}

const mode = await sql("SELECT private.use_open_lessons();");
assert(mode === "t" || mode === "f", "Missing lesson billing switch");
const reviewing = mode === "t";
console.log(
  `Fixed calendar 27. Replay variable calendar with BILLING_TEST_MODE=${reviewing ? "reviewed" : "legacy"} FAMILY_SEED=${fresh} supabase/tests/http/missed_lesson_billing.sh`,
);
const expectedMode = Deno.env.get("BILLING_TEST_MODE");
if (expectedMode !== undefined) assertEquals(reviewing ? "reviewed" : "legacy", expectedMode, "Unexpected lesson billing switch");
console.log(reviewing ? "Reviewed lesson billing" : "Legacy lesson billing");

function reviewed(owner: string, school: string, action: string, args: Record<string, string>) {
  const request = `'${school}', '${action}', '` + JSON.stringify(args).replaceAll("'", "''") + `'::jsonb`;
  return asUser(owner, `DO $$
    DECLARE result jsonb;
    BEGIN
      result := review_lesson_change(${request});
      IF (review_lesson_change(${request}, result->>'proof')->>'confirmed') IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'Review not confirmed';
      END IF;
    END;
    $$`);
}

function waive(owner: string, l: Lesson, school: string) {
  if (reviewing) return reviewed(owner, school, "waive", {
    session: l.session, student: l.child, reason: "Goodwill at parent request",
  });
  return asUser(owner, `SELECT undo_absence_charge('${l.session}','${l.child}','Goodwill at parent request')`);
}

function mark(s: Scenario, l: Lesson, status: string) {
  return `INSERT INTO attendance(lesson_session_id,student_id,status,marked_by)
          VALUES ('${l.session}','${l.child}','${status}','${s.coachProfileId}')
          ON CONFLICT(lesson_session_id,student_id) DO UPDATE SET status = EXCLUDED.status;`;
}

function missReason(f: Family, event: Event, balance?: number) {
  if (f.midMonth) return reviewing ? "setting_off" : "";
  if (event === "notice") return "notice_in_time";
  if (!f.pack) return "charged_adhoc";
  if (balance === 0) return reviewing ? "charged_adhoc" : "package_ended";
  return f.pack.dated ? "dated_package" : "charged_package";
}

async function lesson(s: Scenario, owner: string, f: Family, l: Lesson, balance?: number) {
  const { date, event, group, child, session } = l;
  const status = event === "rain"
    ? "cancelled_rain"
    : event === "present" || event === "rainAfterBill"
    ? "present"
    : "absent";
  const decision =
    `SELECT reason FROM absence_decisions WHERE lesson_session_id = '${session}' AND student_id = '${child}';`;
  const draw = `SELECT 'draw=' || count(*) FROM package_applications
                  WHERE lesson_session_id = '${session}' AND student_id = '${child}' AND reversed_at IS NULL;`;
  const waived = event === "waive" || event === "waiveThenCorrect";
  const corrected = event === "correct" || event === "waiveThenCorrect";
  const forecast = asUser(
    s.parentProfileId,
    `
    SELECT 'forecast=' || cost || '/' || coalesce(told_in_time::text, 'none')
    FROM missed_lesson_costs('${child}', ARRAY['${group}'::uuid], ARRAY['${date}'::date])
    WHERE class_id = '${group}' AND session_date = '${date}'`,
  );
  const actual = await sql(`
    ${
    event === "notice"
      ? `SET LOCAL swimsync.now = '${date} 05:00+08';
      INSERT INTO absence_notices(tenant_id,student_id,class_id,session_date,scheduled_start,source,received_at,recorded_by)
      VALUES ('${s.tenantId}','${child}','${group}','${date}','${date} 10:00+08','parent',app_now(),'${s.parentProfileId}');`
      : ""
  }
    SET LOCAL swimsync.now = '${date} 09:00+08';
    ${status === "absent" ? forecast : ""}
    SET LOCAL swimsync.now = '${date} 11:00+08';
    INSERT INTO lesson_sessions(id,class_id,session_date,start_time,end_time,status)
    VALUES ('${session}','${group}','${date}','10:00','11:00','completed');
    ${mark(s, l, status)}
    ${decision}
    ${draw}
    SET LOCAL swimsync.now = '${date} 12:00+08';
    ${waived ? waive(owner, l, s.tenantId) + decision + draw : ""}
    SET LOCAL swimsync.now = '${date} 13:00+08';
    ${corrected ? mark(s, l, "present") + decision + draw : ""}
  `);
  const expected = status === "absent" ? missReason(f, event, balance) : "";
  const rows = actual.split(/\n+/);
  if (status === "absent") {
    const prediction = rows.shift();
    assert(
      prediction && /^forecast=(package|adhoc|free)\/(true|none)$/.test(prediction),
      date + " missing forecast",
    );
    const [cost, timely] = prediction.slice(9).split("/");
    assertEquals(timely, event === "notice" ? "true" : "none", date);
    const initial = rows[0] === "charged_package" ? "package" : rows[0] === "charged_adhoc" ? "adhoc" : "free";
    assertEquals(timely === "true" ? "free" : cost, initial, date + " forecast before " + event);
  }
  assertEquals(rows, [
    ...(expected ? [expected] : []),
    expected === "charged_package" || (balance && status === "present") ? "draw=1" : "draw=0",
    ...(waived ? ["undone", "draw=0"] : []),
    ...(corrected ? ["not_missed", balance && !(reviewing && waived) ? "draw=1" : "draw=0"] : []),
  ], date + " " + event);
  if (reviewing && event === "waiveThenCorrect") {
    assertEquals(await sql(`SELECT a.status FROM attendance a JOIN private.lesson_waivers w
        ON w.lesson_session_id=a.lesson_session_id AND w.student_id=a.student_id AND w.reversed_at IS NULL
      WHERE a.lesson_session_id='${session}' AND a.student_id='${child}';`), "present");
    return null;
  }
  return status === "present" || corrected
    ? "present"
    : expected.startsWith("charged") && event !== "waive"
    ? "absent"
    : null;
}

async function purchase(s: Scenario, pack: NonNullable<Family["pack"]>, month: string) {
  const id = crypto.randomUUID();
  await sql(`
    SET LOCAL swimsync.now = '${month}-01 08:00+08';
    INSERT INTO package_products(id,tenant_id,name,lesson_count,rate_per_lesson,validity_weeks,no_expiry)
    VALUES ('${id}','${s.tenantId}','Family ${month}',${pack.lessons},25,4,${!pack.dated});
    INSERT INTO parent_packages(id,tenant_id,parent_id,product_id,status,start_date,confirmed_at)
    VALUES ('${id}','${s.tenantId}','${s.parentId}','${id}','active','${month}-01',app_now());
  `);
  return id;
}

type Coverage = Array<Event | "renewal" | "extension">;

async function simulate(s: Scenario, owner: string, f: Family, run: Run, done: Coverage) {
  const schedule = calendar(f, s, run);
  const draws: string[] = [];
  const bills: string[] = [];
  const items: string[] = [];
  const notes: string[] = [];
  const remaining = new Map<string, number>();
  let pack = "";
  let credit = 0;
  for (const [i, month] of months.entries()) {
    if (f.pack && (i === 0 || (i === 2 && f.pack.renew))) {
      if (pack) assertEquals(remaining.get(pack), 0, "renew only after using the old package");
      pack = await purchase(s, f.pack, month);
      if (i > 0) done.push("renewal");
      remaining.set(pack, f.pack.lessons * 25);
    }
    let gross = 0;
    for (const l of schedule[i]) {
      let charge;
      try {
        charge = await lesson(s, owner, f, l, remaining.get(pack));
      } catch (cause) {
        throw new Error(`${l.date} ${l.event} with ${remaining.get(pack) ?? "monthly"} balance`, { cause });
      }
      if (l.event !== "waiveAfterBill" && l.event !== "rainAfterBill") done.push(l.event);
      if (!charge) continue;
      if (pack && (remaining.get(pack) ?? 0) > 0) {
        draws.push([pack, l.session, l.child, 25].join("/"));
        remaining.set(pack, remaining.get(pack)! - 25);
        assert(remaining.get(pack)! >= 0);
      } else {
        gross += 30;
        items.push([month, l.date, l.child, charge, 30].join("/"));
      }
    }
    if (f.pack?.dated && i === 0) {
      const end = await sql(`SET LOCAL swimsync.now = '2026-09-27 10:00+08';
        ${
        reviewing ? reviewed(owner, s.tenantId, "extend", {
          package: pack, seen_end: "2026-09-29", end: "2026-10-31", reason: "Time for remaining lessons",
        }) + `SELECT expires_on FROM parent_packages WHERE id='${pack}';` : asUser(
          owner,
          `SELECT extend_package_to('${pack}','2026-09-29','2026-10-31','Time for remaining lessons')`,
        )
      }`);
      assertEquals(end, "2026-10-31");
      done.push("extension");
    }
    const { now } = monthEnded(month, { at: "first-instant" });
    const result = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      billing_month: month,
      now,
    });
    assertEquals(result.status, "complete — billing month sealed", month);
    const { data: periods } = await s.db.from("billing_periods").select("billing_month")
      .eq("tenant_id", s.tenantId).order("billing_month").throwOnError();
    assertEquals(periods!.map((p) => p.billing_month), months.slice(0, i + 1), "saved month seals");
    if (gross) bills.push([month, gross, credit, gross - credit].join("/"));
    credit = 0;
    assertEquals(await s.tenantCreditBalance(), 0);
    for (const l of schedule[i]) {
      if (l.event !== "waiveAfterBill" && l.event !== "rainAfterBill") continue;
      const next = months[i + 1];
      await sql(`SET LOCAL swimsync.now = '${next}-01 09:00+08';
        ${l.event === "waiveAfterBill" ? waive(owner, l, s.tenantId) : mark(s, l, "cancelled_rain")}`);
      credit += 30;
      notes.push(l.session + "/30");
      assertEquals(await s.tenantCreditBalance(), credit);
      done.push(l.event);
    }
    const { data: invoices } = await s.db.from("invoices")
      .select(
        "billing_month,gross_amount,credit_applied,net_amount,invoice_items(session_date,student_id,attendance_status,amount)",
      )
      .eq("tenant_id", s.tenantId).order("billing_month").throwOnError();
    assertEquals(
      invoices!.map((b) => [b.billing_month, b.gross_amount, b.credit_applied, b.net_amount].join("/")),
      bills,
      month,
    );
    assertEquals(
      invoices!.flatMap((b) =>
        b.invoice_items.map((x) =>
          [b.billing_month, x.session_date, x.student_id, x.attendance_status, x.amount].join("/")
        )
      ).sort(),
      items.sort(),
      month,
    );
    const { data: packages } = await s.db.from("parent_packages")
      .select("id,value_remaining,package_applications(lesson_session_id,student_id,amount,reversed_at)")
      .eq("tenant_id", s.tenantId).throwOnError();
    assertEquals(
      packages!.map((p) => [p.id, p.value_remaining].join("/")).sort(),
      Array.from(remaining, (pair) => pair.join("/")).sort(),
      month,
    );
    assertEquals(
      packages!.flatMap((p) =>
        p.package_applications.filter((x) => !x.reversed_at)
          .map((x) => [p.id, x.lesson_session_id, x.student_id, x.amount].join("/"))
      ).sort(),
      draws.sort(),
      month,
    );
    const { data: credits } = await s.db.from("credit_notes").select("lesson_session_id,amount").eq(
      "tenant_id",
      s.tenantId,
    ).throwOnError();
    assertEquals(credits!.map((c) => [c.lesson_session_id, c.amount].join("/")).sort(), notes.sort(), month);
  }
  const checks = await checkInvariants(s.db, s.parentId);
  assert(checks.ok, checks.problems.join(", "));
}

for (const run of [{ seed: 27, variable: false }, { seed: fresh, variable: true }]) {
  Deno.test(`three months • ${run.variable ? "variable" : "fixed"} seed ${run.seed}`, async (t) => {
    const done: Coverage = [];
    for (const f of families) {
      const passed = await t.step(f.name, async () => {
        const s = await newScenario({
          price: 30,
          billing: monthEnded(months[0]),
          enrolledAt: f.midMonth ? "2026-09-15" : "2026-09-01",
          secondClass: f.second ? { price: 30 } : undefined,
        });
        const owner = crypto.randomUUID();
        const errors: unknown[] = [];
        try {
          await setup(s, owner, f);
          await simulate(s, owner, f, run, done);
        } catch (error) {
          errors.push(error);
        }
        await removeFamilyData(s, owner).catch((error) => errors.push(error));
        await s.teardown().catch((error) => errors.push(error));
        if (errors.length === 1) throw errors[0];
        if (errors.length > 1) {
          throw new AggregateError(errors, `Family simulation failed for tenant ${s.tenantId}`);
        }
      });
      assert(passed, f.name + " did not complete");
    }
    const count = (...keys: Coverage) => done.filter((event) => keys.includes(event)).length;
    const counts = {
      timely: count("notice"),
      misses: count("miss"),
      rain: count("rain"),
      waivers: count("waive", "waiveThenCorrect", "waiveAfterBill"),
      corrections: count("correct", "waiveThenCorrect", "rainAfterBill"),
      lateWaiver: count("waiveAfterBill"),
      lateCorrection: count("rainAfterBill"),
      double: count("waiveThenCorrect"),
      extension: count("extension"),
      renewal: count("renewal"),
    };
    console.log(counts);
    const minimum = {
      timely: 4,
      misses: 6,
      rain: 3,
      waivers: 4,
      corrections: 3,
      lateWaiver: 1,
      lateCorrection: 1,
      double: reviewing ? 2 : 1,
      extension: 1,
      renewal: 1,
    };
    for (const key of Object.keys(minimum) as (keyof typeof minimum)[]) {
      assert(counts[key] >= minimum[key], `${key}: expected at least ${minimum[key]}, saw ${counts[key]}`);
    }
  });
}
