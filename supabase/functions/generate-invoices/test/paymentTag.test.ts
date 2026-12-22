import { assertEquals } from "jsr:@std/assert@1";
import { createClient } from "npm:@supabase/supabase-js@2.110.2";
import { generateInvoices } from "../core.ts";
import { checkInvariants, getInvoice, monthEnded, newScenario, type Scenario } from "./helpers.ts";

const MONTH = monthEnded("2027-01");
const LESSONS = ["2027-01-02", "2027-01-09", "2027-01-16", "2027-01-23", "2027-01-30"];

async function billingAdmin(s: Scenario, onTeardown: (remove: () => Promise<void>) => void) {
  const email = `tag-owner-${s.tag}@test.local`;
  const nonce = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
  await s.db.from("staff_invitations").insert({ nonce, email, role: "tenant_admin", tenant_id: s.tenantId }).throwOnError();
  const { data: created, error } = await s.db.auth.admin.createUser({
    email,
    password: "password123",
    email_confirm: true,
    user_metadata: { full_name: `Owner ${s.tag}`, role: "tenant_admin", tenant_id: s.tenantId, invitation_nonce: nonce },
  });
  if (error) throw error;
  onTeardown(async () => {
    await s.db.from("audit_log").delete().eq("tenant_id", s.tenantId).throwOnError();
    const removed = await s.db.auth.admin.deleteUser(created.user!.id);
    if (removed.error) throw removed.error;
  });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("ANON_KEY")!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const signedIn = await admin.auth.signInWithPassword({ email, password: "password123" });
  if (signedIn.error) throw signedIn.error;
  return admin;
}

async function billWith(tag: "monthly" | "package", packageLessons: number) {
  const s = await newScenario({ price: 30, billing: MONTH });
  let removeAdmin = async () => {};
  try {
    const admin = await billingAdmin(s, (remove) => { removeAdmin = remove; });
    if (packageLessons) {
      const { data: product } = await s.db.from("package_products").insert({
        tenant_id: s.tenantId, name: `Tagged ${s.tag}`, lesson_count: packageLessons, rate_per_lesson: 25, validity_weeks: 26,
      }).select("id").single().throwOnError();
      await s.db.from("parent_packages").insert({
        tenant_id: s.tenantId, parent_id: s.parentId, product_id: product.id, status: "active", confirmed_at: "2026-12-01T04:00:00Z",
      }).throwOnError();
    }
    await admin.rpc("set_student_payment_tag", { p_student_id: s.studentId, p_tag: tag === "monthly" ? "package" : "monthly" }).throwOnError();
    await admin.rpc("set_student_payment_tag", { p_student_id: s.studentId, p_tag: tag }).throwOnError();
    const { data: saved } = await admin.from("student_payment_tags").select("payment_tag").eq("student_id", s.studentId).single().throwOnError();
    assertEquals(saved.payment_tag, tag);

    for (const date of LESSONS) await s.mark(await s.addSession(date), "present");
    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: MONTH.billingMonth, now: s.now,
    });
    const invoice = await getInvoice(s.db, s.parentId, MONTH.billingMonth);
    const invariants = await checkInvariants(s.db, s.parentId);
    assertEquals(invariants.problems, []);
    const { data: draws } = await s.db.from("package_applications").select("amount, lesson_date")
      .eq("student_id", s.studentId).order("lesson_date").throwOnError();
    const { data: items } = await s.db.from("invoice_items").select("session_date, amount, attendance_status")
      .eq("student_id", s.studentId).order("session_date").throwOnError();
    return { gross: invoice?.gross, pack: invoice?.package_applied, credit: invoice?.credit_applied, net: invoice?.net, items, draws };
  } finally {
    try {
      await removeAdmin();
    } finally {
      await s.teardown();
    }
  }
}

Deno.test("the same lessons give the same bill with either payment tag", async () => {
  const [monthly, tagged] = [await billWith("monthly", 0), await billWith("package", 0)];
  assertEquals(monthly.net, 150);
  assertEquals(monthly.items?.length, 5);
  assertEquals(tagged, monthly);
});

Deno.test("and with a package that covers part of the month", async () => {
  const [monthly, tagged] = [await billWith("monthly", 2), await billWith("package", 2)];
  assertEquals(monthly.draws?.length, 2);
  assertEquals(monthly.net, 90);
  assertEquals(tagged, monthly);
});

Deno.test("the billing engine's own key cannot read the tag", async () => {
  const s = await newScenario({ price: 30, billing: MONTH });
  try {
    const { data, error } = await s.db.from("student_payment_tags").select("payment_tag");
    assertEquals([data, error?.code], [null, "42501"]);
  } finally {
    await s.teardown();
  }
});
