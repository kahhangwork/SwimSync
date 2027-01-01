
import {
  createClient,
  type SupabaseClient,
} from "npm:@supabase/supabase-js@2.110.2";
import {
  APP_TIMEZONE,
  dateInTimeZone,
  earliestEnrolmentDate,
  expectedLessonDates,
} from "../dates.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "http://127.0.0.1:54321";
const SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY") ?? "";

if (!SERVICE_ROLE_KEY) {
  throw new Error(
    "SERVICE_ROLE_KEY is required. Run via ./test.sh, or export it from `supabase status -o env`."
  );
}

export function svc(): SupabaseClient {
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function svcSeeingOnly(tenantIds: string[]): SupabaseClient {
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      fetch: (input, init) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        if (url.pathname === "/rest/v1/tenants") url.searchParams.append("id", `in.(${tenantIds.join(",")})`);
        return fetch(url, init);
      },
    },
  });
}

export function svcLinkReplacedAfterLookup(table: "invoices" | "parent_packages", token: string, next: string, claimedAt: string | null = null): SupabaseClient {
  let replaced = false;
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      fetch: async (input, init) => {
        const answer = await fetch(input, init);
        if (!replaced) {
          replaced = true;
          await svc().from(table).update({ public_token: next, paid_claimed_at: claimedAt }).eq("public_token", token).throwOnError();
        }
        return answer;
      },
    },
  });
}

export type BillingWindow = {
  billingMonth: string;
  now: Date;
  enrolledAt: string;
};

function lastDayOf(billingMonth: string): number {
  const [y, m] = billingMonth.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}

export function monthEnded(
  billingMonth: string,
  opts: { at?: "settled" | "first-instant" | "not-yet-ended" } = {}
): BillingWindow {
  if (!/^\d{4}-\d{2}$/.test(billingMonth)) {
    throw new Error(`monthEnded: bad billing month ${billingMonth}`);
  }
  const [y, m] = billingMonth.split("-").map(Number);
  const at = opts.at ?? "settled";

  let now: Date;
  if (at === "not-yet-ended") {
    now = new Date(Date.UTC(y, m - 1, lastDayOf(billingMonth), 23 - 8, 59));
  } else if (at === "first-instant") {
    now = new Date(Date.UTC(y, m, 1, -8));
  } else {
    now = new Date(Date.UTC(y, m, 8, 2 - 8));
  }

  const enrolledAt = `${billingMonth}-01`;

  return { billingMonth, now, enrolledAt };
}

export type Scenario = {
  db: SupabaseClient;
  tag: string;
  now?: Date;
  billingMonth?: string;
  coachId: string;
  coachProfileId: string;
  tenantId: string;
  classId: string;
  locationId: string;
  categoryId: string;
  categoryId2: string;
  parentId: string;
  parentProfileId: string;
  studentId: string;
  classId2?: string;
  studentId2?: string;
  addSession: (date: string, classId?: string) => Promise<string>;
  mark: (sessionId: string, status: string, studentId?: string) => Promise<void>;
  setRate: (
    opts: { from: string; price?: number; paidCoachId?: string; classId?: string },
  ) => Promise<void>;
  addUnclaimedStudent: (opts?: {
    name?: string;
    classId?: string;
    enrolment?: "trial" | "ongoing" | "none";
    on?: string;
  }) => Promise<string>;
  settle: (
    studentId: string,
    opts: {
      through: string;
      kind?: "paid_outside" | "written_off";
      amount?: number;
      reversed?: boolean;
    }
  ) => Promise<string>;
  bookTrial: (
    studentId: string,
    date: string,
    opts?: { classId?: string; categoryId?: string }
  ) => Promise<string>;
  bookMakeup: (
    studentId: string,
    date: string,
    opts: { homeClassId: string; classId?: string; categoryId?: string }
  ) => Promise<string>;
  setTrialRate: (
    categoryId: string,
    rate: number,
    effectiveFrom: string
  ) => Promise<void>;
  creditBalance: () => Promise<number>;
  tenantCreditBalance: () => Promise<number>;
  completeMonth: (
    billingMonth: string,
    classId?: string,
    now?: Date
  ) => Promise<void>;
  teardown: () => Promise<void>;
};

async function createRoleUser(
  db: SupabaseClient,
  email: string,
  role: "coach" | "parent",
  fullName: string,
  extra?: Record<string, unknown>
): Promise<string> {
  let invitationNonce: string | undefined;
  if (role === "coach") {
    invitationNonce = crypto.randomUUID().replaceAll("-", "") +
      crypto.randomUUID().replaceAll("-", "");
    const { error: invErr } = await db.from("staff_invitations").insert({
      nonce: invitationNonce,
      email,
      role,
      tenant_id: extra?.tenant_id,
    });
    if (invErr) throw new Error(`staff invitation failed: ${invErr.message}`);
  }
  const { data, error } = await db.auth.admin.createUser({
    email,
    password: "password123",
    email_confirm: true,
    user_metadata: {
      full_name: fullName,
      role,
      ...(extra ?? {}),
      ...(invitationNonce ? { invitation_nonce: invitationNonce } : {}),
    },
  });
  if (error || !data.user) {
    throw new Error(`createUser(${role}) failed: ${error?.message}`);
  }
  return data.user.id;
}

export async function newScenario(
  opts: {
    price?: number;
    secondClass?: { price?: number };
    enrolledAt?: string;
    dayOfWeek?: string;
    billing?: BillingWindow;
  } = {}
): Promise<Scenario> {
  const db = svc();
  const price = opts.price ?? 30;
  const tag = crypto.randomUUID().slice(0, 8);
  const dayOfWeek = opts.dayOfWeek ?? "saturday";
  const scenarioNow = opts.billing?.now;
  const billingMonth = opts.billing?.billingMonth;
  const enrolledAt = opts.enrolledAt ?? opts.billing?.enrolledAt;
  const enrolExtra = enrolledAt ? { enrolled_at: enrolledAt } : {};

  if (opts.billing) {
    const { billingMonth: bm, now } = opts.billing;
    const monthStart = `${bm}-01`;
    const monthEnd = `${bm}-${String(lastDayOf(bm)).padStart(2, "0")}`;
    const today = dateInTimeZone(now, APP_TIMEZONE);
    const from = enrolledAt && enrolledAt > monthStart ? enrolledAt : monthStart;
    const to = today < monthEnd ? today : monthEnd;
    const due = expectedLessonDates(dayOfWeek, from, to);
    if (due.length === 0) {
      throw new Error(
        `newScenario: vacuous fixture — a ${dayOfWeek} class has ZERO expected ` +
          `lessons in ${bm} for the window ${from}..${to} (clock ${now.toISOString()}). ` +
          `The completeness gate would pass by having nothing to check, so the ` +
          `test would prove nothing. Fix the month, the weekday or the clock.`
      );
    }
  }

  const { data: tenantRow, error: tenantErr } = await db
    .from("tenants")
    .insert({
      slug: `test-${tag}`,
      display_name: `Test Tenant ${tag}`,
      join_code: `SWIM-${tag.slice(0, 4).toUpperCase()}`,
    })
    .select("id")
    .single();
  if (tenantErr || !tenantRow) {
    throw new Error(`tenant insert failed: ${tenantErr?.message}`);
  }
  const tenantId = tenantRow.id as string;

  const coachProfileId = await createRoleUser(
    db,
    `coach-${tag}@test.local`,
    "coach",
    `Coach ${tag}`,
    { tenant_id: tenantId }
  );
  const { data: coachRow } = await db
    .from("coaches")
    .select("id")
    .eq("profile_id", coachProfileId)
    .single();
  const coachId = coachRow!.id as string;

  const { data: cats } = await db
    .from("class_categories")
    .insert([
      { tenant_id: tenantId, name: "Default Group" },
      { tenant_id: tenantId, name: "Default Private" },
    ])
    .select("id, name").throwOnError();
  const categoryId = (cats ?? []).find((c) => c.name === "Default Group")!
    .id as string;
  const categoryId2 = (cats ?? []).find((c) => c.name === "Default Private")!
    .id as string;

  const { data: loc } = await db
    .from("locations")
    .insert({ tenant_id: tenantId, name: "Test Pool" })
    .select("id")
    .single().throwOnError();
  const locationId = loc!.id as string;

  const { data: cls } = await db
    .from("classes")
    .insert({
      coach_id: coachId,
      title: `Class ${tag}`,
      day_of_week: dayOfWeek,
      start_time: "10:00",
      end_time: "11:00",
      location_id: locationId,
      price_per_lesson: price,
      category_id: categoryId,
    })
    .select("id")
    .single().throwOnError();
  const classId = cls!.id as string;

  const parentProfileId = await createRoleUser(
    db,
    `parent-${tag}@test.local`,
    "parent",
    `Parent ${tag}`
  );
  const { data: parentRow } = await db
    .from("parents")
    .select("id")
    .eq("profile_id", parentProfileId)
    .single();
  const parentId = parentRow!.id as string;

  const { data: stu } = await db
    .from("students")
    .insert({
      full_name: `Kid ${tag}`,
      assignment_status: "assigned",
      is_active: true,
      tenant_id: tenantId,
    })
    .select("id")
    .single().throwOnError();
  const studentId = stu!.id as string;

  await db.from("parent_students").insert({
    parent_id: parentId,
    student_id: studentId,
  }).throwOnError();
  await db.from("student_class_enrolments").insert({
    student_id: studentId,
    class_id: classId,
    is_active: true,
    ...enrolExtra,
  }).throwOnError();

  const classIds: string[] = [classId];
  const studentIds: string[] = [studentId];

  let classId2: string | undefined;
  let studentId2: string | undefined;

  if (opts.secondClass) {
    const { data: cls2 } = await db
      .from("classes")
      .insert({
        coach_id: coachId,
        title: `Class2 ${tag}`,
        day_of_week: "sunday",
        start_time: "10:00",
        end_time: "11:00",
        location_id: locationId,
        price_per_lesson: opts.secondClass.price ?? price,
        category_id: categoryId2,
      })
      .select("id")
      .single().throwOnError();
    classId2 = cls2!.id as string;
    classIds.push(classId2);

    const { data: stu2 } = await db
      .from("students")
      .insert({
        full_name: `Kid2 ${tag}`,
        assignment_status: "assigned",
        is_active: true,
        tenant_id: tenantId,
      })
      .select("id")
      .single().throwOnError();
    studentId2 = stu2!.id as string;
    studentIds.push(studentId2);

    await db.from("parent_students").insert({
      parent_id: parentId,
      student_id: studentId2,
    }).throwOnError();
    await db.from("student_class_enrolments").insert({
      student_id: studentId2,
      class_id: classId2,
      is_active: true,
      ...enrolExtra,
    }).throwOnError();
  }

  const sessionIds: string[] = [];

  async function addSession(
    date: string,
    forClassId?: string
  ): Promise<string> {
    const { data: s, error } = await db
      .from("lesson_sessions")
      .insert({
        class_id: forClassId ?? classId,
        session_date: date,
        status: "completed",
      })
      .select("id")
      .single();
    if (error || !s) throw new Error(`addSession failed: ${error?.message}`);
    sessionIds.push(s.id as string);
    return s.id as string;
  }

  async function mark(
    sessionId: string,
    status: string,
    forStudentId?: string
  ): Promise<void> {
    const { error } = await db.from("attendance").upsert(
      {
        lesson_session_id: sessionId,
        student_id: forStudentId ?? studentId,
        status,
        marked_by: coachProfileId,
      },
      { onConflict: "lesson_session_id,student_id" }
    );
    if (error) throw new Error(`mark failed: ${error.message}`);
  }

  async function completeMonth(
    monthToComplete: string,
    forClassId?: string,
    now: Date = scenarioNow ?? new Date()
  ): Promise<void> {
    const billingMonth = monthToComplete;
    const cid = forClassId ?? classId;

    const { data: enrolled } = await db
      .from("student_class_enrolments")
      .select("student_id")
      .eq("class_id", cid)
      .eq("is_active", true);
    const students = (enrolled ?? []).map((e) => e.student_id as string);

    const { data: cls } = await db
      .from("classes")
      .select("day_of_week")
      .eq("id", cid)
      .single();

    const [y, m] = billingMonth.split("-").map(Number);
    const monthStart = `${billingMonth}-01`;
    const monthEnd = `${billingMonth}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;

    const { data: enrolRows } = await db
      .from("student_class_enrolments")
      .select("enrolled_at")
      .eq("class_id", cid);
    const earliest = earliestEnrolmentDate(
      (enrolRows ?? []).map((e) => e.enrolled_at),
      APP_TIMEZONE
    );

    const today = dateInTimeZone(now, APP_TIMEZONE);
    const from = earliest && earliest > monthStart ? earliest : monthStart;
    const to = today < monthEnd ? today : monthEnd;

    const { data: existing } = await db
      .from("lesson_sessions")
      .select("session_date")
      .eq("class_id", cid)
      .gte("session_date", monthStart)
      .lte("session_date", monthEnd);
    const have = new Set((existing ?? []).map((s) => s.session_date as string));

    for (const date of expectedLessonDates(String(cls!.day_of_week), from, to)) {
      if (have.has(date)) continue;
      const sid = await addSession(date, cid);
      for (const stu of students) await mark(sid, "cancelled_rain", stu);
    }
  }

  async function tenantCreditBalance(): Promise<number> {
    const { data } = await db
      .from("parent_tenant_balances")
      .select("credit_balance")
      .eq("parent_id", parentId)
      .eq("tenant_id", tenantId)
      .maybeSingle();
    return Number(data?.credit_balance ?? 0);
  }

  async function creditBalance(): Promise<number> {
    return await tenantCreditBalance();
  }

  async function setRate(opts: {
    from: string;
    price?: number;
    paidCoachId?: string;
    classId?: string;
  }): Promise<void> {
    const cid = opts.classId ?? classId;

    const { data: current } = await db
      .from("class_rates")
      .select("price_per_lesson, paid_coach_id")
      .eq("class_id", cid)
      .lte("effective_from", opts.from)
      .order("effective_from", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { error } = await db.from("class_rates").upsert({
      class_id: cid,
      effective_from: opts.from,
      price_per_lesson: opts.price ?? Number(current?.price_per_lesson),
      paid_coach_id: opts.paidCoachId ?? current?.paid_coach_id ?? coachId,
    }, { onConflict: "class_id,effective_from" });

    if (error) throw new Error(`setRate: ${error.message}`);
  }

  async function teardown(): Promise<void> {
    await db.from("makeup_bookings").delete().eq("tenant_id", tenantId);
    await db.from("trial_bookings").delete().eq("tenant_id", tenantId);
    await db.from("trial_rates").delete().eq("tenant_id", tenantId);

    const { data: tNotes } = await db
      .from("credit_notes").select("id").eq("tenant_id", tenantId);
    const noteIds = (tNotes ?? []).map((r) => r.id as string);
    if (noteIds.length) {
      await db.from("credit_applications").delete().in("credit_note_id", noteIds);
      await db.from("credit_notes").delete().in("id", noteIds);
    }

    const { data: tInvoices } = await db
      .from("invoices").select("id").eq("tenant_id", tenantId);
    const invoiceIds = (tInvoices ?? []).map((r) => r.id as string);
    if (invoiceIds.length) {
      await db.from("credit_applications").delete().in("invoice_id", invoiceIds);
      await db.from("payment_records").delete().in("invoice_id", invoiceIds);
      await db.from("invoice_items").delete().in("invoice_id", invoiceIds);
      await db.from("invoices").delete().in("id", invoiceIds);
    }
    await db.from("invoices").delete().eq("parent_id", parentId);

    const { data: tPkgs } = await db
      .from("parent_packages").select("id").eq("tenant_id", tenantId);
    const pkgIds = (tPkgs ?? []).map((r) => r.id as string);
    if (pkgIds.length) {
      await db.from("package_applications").delete().in("parent_package_id", pkgIds);
    }

    const { data: tStudents } = await db
      .from("students").select("id").eq("tenant_id", tenantId);
    const studentSweep = [
      ...new Set([...(tStudents ?? []).map((r) => r.id as string), ...studentIds]),
    ];

    const { data: tClasses } = await db
      .from("classes").select("id").eq("tenant_id", tenantId);
    const classSweep = [
      ...new Set([...(tClasses ?? []).map((r) => r.id as string), ...classIds]),
    ];

    if (classSweep.length) {
      const { data: tSessions } = await db
        .from("lesson_sessions").select("id").in("class_id", classSweep);
      const sessionSweep = [
        ...new Set([...(tSessions ?? []).map((r) => r.id as string), ...sessionIds]),
      ];
      if (sessionSweep.length) {
        await db.from("attendance").delete().in("lesson_session_id", sessionSweep);
        await db.from("lesson_sessions").delete().in("id", sessionSweep);
      }
      await db.from("student_class_enrolments").delete().in("class_id", classSweep);
    }

    if (studentSweep.length) {
      await db.from("student_class_enrolments").delete().in("student_id", studentSweep);
      await db.from("parent_students").delete().in("student_id", studentSweep);
      await db.from("students").delete().in("id", studentSweep);
    }

    if (classSweep.length) {
      await db.from("classes").delete().in("id", classSweep);
    }

    await db.from("parent_tenant_balances").delete().eq("tenant_id", tenantId);
    await db.from("parent_tenants").delete().eq("tenant_id", tenantId);
    await db.from("audit_log").delete().eq("tenant_id", tenantId);
    await db.from("billing_periods").delete().eq("tenant_id", tenantId);

    const { error: pErr } = await db.auth.admin.deleteUser(parentProfileId);
    const { error: cErr } = await db.auth.admin.deleteUser(coachProfileId);
    if (pErr || cErr) {
      throw new Error(
        `teardown could not remove users for tenant ${tenantId}: ${pErr?.message ?? ""} ${cErr?.message ?? ""}`
      );
    }

    const { error: tErr } = await db.from("tenants").delete().eq("id", tenantId);
    if (tErr) {
      throw new Error(
        `teardown left tenant ${tenantId} behind: ${tErr.message}. Something still references it.`
      );
    }
  }

  async function addUnclaimedStudent(
    opts: {
      name?: string;
      classId?: string;
      enrolment?: "trial" | "ongoing" | "none";
      on?: string;
    } = {}
  ): Promise<string> {
    const targetClass = opts.classId ?? classId;
    const enrolment = opts.enrolment ?? "ongoing";

    if (enrolment === "trial" && !opts.on) {
      throw new Error("addUnclaimedStudent({enrolment:'trial'}) requires `on`");
    }

    const { data: student, error } = await db
      .from("students")
      .insert({
        full_name: opts.name ?? `Unclaimed ${tag}`,
        tenant_id: tenantId,
        assignment_status: enrolment === "none" ? "unassigned" : "assigned",
      })
      .select("id")
      .single();
    if (error || !student) {
      throw new Error(`addUnclaimedStudent failed: ${error?.message}`);
    }
    studentIds.push(student.id as string);


    if (enrolment !== "none") {
      const isTrial = enrolment === "trial";
      const { error: eErr } = await db.from("student_class_enrolments").insert({
        student_id: student.id,
        class_id: targetClass,
        ...(isTrial ? { enrolled_at: opts.on } : enrolExtra),
        unenrolled_at: isTrial ? opts.on : null,
        is_active: !isTrial,
      });
      if (eErr) throw new Error(`enrolling unclaimed student: ${eErr.message}`);
    }

    return student.id as string;
  }

  async function settle(
    sid: string,
    opts: {
      through: string;
      kind?: "paid_outside" | "written_off";
      amount?: number;
      reversed?: boolean;
    }
  ): Promise<string> {
    const kind = opts.kind ?? "paid_outside";
    const { data, error } = await db
      .from("student_settlements")
      .insert({
        tenant_id: tenantId,
        student_id: sid,
        settled_through: opts.through,
        kind,
        amount: kind === "paid_outside" ? (opts.amount ?? 30) : null,
        method: kind === "paid_outside" ? "PayNow" : null,
        recorded_by: coachProfileId,
        ...(opts.reversed
          ? { reversed_at: new Date().toISOString(), reversed_by: coachProfileId }
          : {}),
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(`settle failed: ${error?.message}`);
    return data.id as string;
  }

  async function bookTrial(
    studentId: string,
    date: string,
    opts: { classId?: string; categoryId?: string } = {}
  ): Promise<string> {
    const cid = opts.classId ?? classId;
    const { data, error } = await db
      .from("trial_bookings")
      .insert({
        tenant_id: tenantId,
        student_id: studentId,
        class_id: cid,
        session_date: date,
        category_id: opts.categoryId ?? categoryId,
        booked_by: coachProfileId,
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(`bookTrial failed: ${error?.message}`);
    return data.id as string;
  }

  async function bookMakeup(
    studentId: string,
    date: string,
    opts: { homeClassId: string; classId?: string; categoryId?: string }
  ): Promise<string> {
    const { data, error } = await db
      .from("makeup_bookings")
      .insert({
        tenant_id: tenantId,
        student_id: studentId,
        class_id: opts.classId ?? classId,
        session_date: date,
        category_id: opts.categoryId ?? categoryId,
        home_class_id: opts.homeClassId,
        booked_by: coachProfileId,
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(`bookMakeup failed: ${error?.message}`);
    return data.id as string;
  }

  async function setTrialRate(
    catId: string,
    rate: number,
    effectiveFrom: string
  ): Promise<void> {
    const { error } = await db.from("trial_rates").insert({
      tenant_id: tenantId,
      category_id: catId,
      rate,
      effective_from: effectiveFrom,
      created_by: coachProfileId,
    });
    if (error) throw new Error(`setTrialRate failed: ${error.message}`);
  }

  return {
    db,
    tag,
    now: scenarioNow,
    billingMonth,
    coachId,
    coachProfileId,
    tenantId,
    classId,
    locationId,
    categoryId,
    categoryId2,
    parentId,
    parentProfileId,
    studentId,
    classId2,
    studentId2,
    addSession,
    mark,
    addUnclaimedStudent,
    settle,
    bookTrial,
    bookMakeup,
    setTrialRate,
    setRate,
    creditBalance,
    tenantCreditBalance,
    completeMonth,
    teardown,
  };
}

export async function getInvoice(
  db: SupabaseClient,
  parentId: string,
  billingMonth: string,
  tenantId?: string
) {
  let q = db
    .from("invoices")
    .select("id, gross_amount, package_applied, credit_applied, balance_adjustment, net_amount, status")
    .eq("parent_id", parentId)
    .eq("billing_month", billingMonth);
  if (tenantId) q = q.eq("tenant_id", tenantId);
  const { data } = await q.maybeSingle();
  if (!data) return null;
  return {
    id: data.id as string,
    gross: Number(data.gross_amount),
    package_applied: Number(data.package_applied),
    credit_applied: Number(data.credit_applied),
    balance_adjustment: Number(data.balance_adjustment),
    net: Number(data.net_amount),
    status: data.status as string,
  };
}

export async function checkInvariants(db: SupabaseClient, parentId: string) {
  const problems: string[] = [];

  const { data: invoices } = await db
    .from("invoices")
    .select("id, gross_amount, package_applied, credit_applied")
    .eq("parent_id", parentId);
  for (const inv of invoices ?? []) {
    const { data: lineItems } = await db
      .from("invoice_items")
      .select("amount")
      .eq("invoice_id", inv.id);
    const itemsSum = (lineItems ?? []).reduce((s, i) => s + Number(i.amount), 0);
    if (Math.abs(itemsSum - Number(inv.gross_amount)) > 0.001) {
      problems.push(
        `invoice ${inv.id}: gross_amount=${inv.gross_amount} but SUM(invoice_items)=${itemsSum}`
      );
    }

    const { data: apps } = await db
      .from("credit_applications")
      .select("amount")
      .eq("invoice_id", inv.id);
    const sum = (apps ?? []).reduce((s, a) => s + Number(a.amount), 0);
    if (Math.abs(sum - Number(inv.credit_applied)) > 0.001) {
      problems.push(
        `invoice ${inv.id}: credit_applied=${inv.credit_applied} but SUM(applications)=${sum}`
      );
    }

    const { data: invItems } = await db
      .from("invoice_items")
      .select("id")
      .eq("invoice_id", inv.id);
    const itemIds = (invItems ?? []).map((i) => i.id as string);
    if (itemIds.length) {
      const { data: pkgApps } = await db
        .from("package_applications")
        .select("amount")
        .in("invoice_item_id", itemIds)
        .is("reversed_at", null);
      const pkgSum = (pkgApps ?? []).reduce((s, a) => s + Number(a.amount), 0);
      const declared = Number(
        (inv as unknown as { package_applied?: number }).package_applied ?? 0
      );
      if (Math.abs(pkgSum - declared) > 0.001) {
        problems.push(
          `invoice ${inv.id}: package_applied=${declared} but SUM(live package_applications)=${pkgSum}`
        );
      }
    }
  }

  for (const inv of invoices ?? []) {
    const { data: lines } = await db
      .from("invoice_items")
      .select("lesson_session_id, student_id")
      .eq("invoice_id", inv.id);
    for (const l of lines ?? []) {
      const { data: drawn } = await db
        .from("package_applications")
        .select("id")
        .eq("lesson_session_id", l.lesson_session_id)
        .eq("student_id", l.student_id)
        .is("reversed_at", null);
      if (drawn?.length) {
        problems.push(
          `invoice ${inv.id}: lesson ${l.lesson_session_id}/${l.student_id} is invoiced AND drawn from a package`
        );
      }
    }
  }

  const { data: notes } = await db
    .from("credit_notes")
    .select("id, amount")
    .eq("parent_id", parentId);
  let sumRemaining = 0;
  for (const n of notes ?? []) {
    const { data: apps } = await db
      .from("credit_applications")
      .select("amount")
      .eq("credit_note_id", n.id);
    const used = (apps ?? []).reduce((s, a) => s + Number(a.amount), 0);
    sumRemaining += Number(n.amount) - used;
  }
  const { data: balances } = await db
    .from("parent_tenant_balances")
    .select("credit_balance")
    .eq("parent_id", parentId);
  const balance = (balances ?? []).reduce(
    (s, b) => s + Number(b.credit_balance),
    0
  );
  if (Math.abs(balance - sumRemaining) > 0.001) {
    problems.push(
      `SUM(parent_tenant_balances)=${balance} but SUM(remaining across notes)=${sumRemaining}`
    );
  }

  return { ok: problems.length === 0, problems };
}

export function unreadable(
  db: SupabaseClient,
  table: string,
  onlyTenantId?: string,
): SupabaseClient {
  const failure = { data: null, error: { message: "stubbed failure" }, count: null };
  const chain: Record<string, unknown> = {
    then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) =>
      Promise.resolve(failure).then(ok, no),
  };
  for (const m of ["select", "single", "maybeSingle", "eq", "in", "is", "gt", "order", "limit"]) {
    chain[m] = () => chain;
  }
  return new Proxy(db, {
    get(target, prop, receiver) {
      if (prop === "rpc" && table === "absence_decisions") {
        return (fn: string, args: Record<string, unknown>, options?: { count: "exact" }) =>
          fn === "billing_lesson_decisions" && (!onlyTenantId || args.p_tenant_id === onlyTenantId) ? chain : target.rpc(fn, args, options);
      }
      if (prop !== "from") return Reflect.get(target, prop, receiver);
      return (name: string) => {
        const real = target.from(name);
        if (name !== table) return real;
        return new Proxy(real, {
          get: (b, p) => {
            if (p === "select") return () => chain;
            const v = Reflect.get(b, p);
            return typeof v === "function" ? v.bind(b) : v;
          },
        });
      };
    },
  }) as SupabaseClient;
}

export function withBadLineItem(db: SupabaseClient): SupabaseClient {
  return new Proxy(db, {
    get(target, prop, receiver) {
      if (prop !== "rpc") return Reflect.get(target, prop, receiver);
      return (fn: string, args: Record<string, unknown>, options?: { count: "exact" }) => {
        if (fn !== "create_invoice_with_items") return target.rpc(fn, args, options);
        const items = args.p_items as Record<string, unknown>[];
        return target.rpc(fn, {
          ...args,
          p_items: items.map((i, n) =>
            n === items.length - 1 ? { ...i, class_title: null } : i
          ),
        });
      };
    },
  }) as SupabaseClient;
}

export function withPriceSavedMidRun(db: SupabaseClient, classId: string, price: number): SupabaseClient {
  return new Proxy(db, {
    get(target, prop, receiver) {
      if (prop !== "rpc") return Reflect.get(target, prop, receiver);
      return async (fn: string, args: Record<string, unknown>, options?: { count: "exact" }) => {
        if (fn === "create_invoice_with_items") {
          await target.from("class_rates").update({ price_per_lesson: price }).eq("class_id", classId).throwOnError();
        }
        return await target.rpc(fn, args, options);
      };
    },
  }) as SupabaseClient;
}

export function withMarkSavedMidRun(db: SupabaseClient, sessionId: string, status: string): SupabaseClient {
  return new Proxy(db, {
    get(target, prop, receiver) {
      if (prop !== "rpc") return Reflect.get(target, prop, receiver);
      return async (fn: string, args: Record<string, unknown>, options?: { count: "exact" }) => {
        if (fn === "create_invoice_with_items") {
          await target.from("attendance").update({ status }).eq("lesson_session_id", sessionId).throwOnError();
        }
        return await target.rpc(fn, args, options);
      };
    },
  }) as SupabaseClient;
}
