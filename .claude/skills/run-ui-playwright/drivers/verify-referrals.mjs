// clock: pinnable

import { execSync } from "node:child_process";
import { launch, loginAdmin, tap, ADMIN, settles, untilText, pollUntil } from "./lib.mjs";

const sql = (q) =>
  execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -tA -c ${JSON.stringify(
      q.replace(/\s+/g, " ")
    )}`
  )
    .toString()
    .trim();

const T = "70000000-0000-0000-0000-000000000001";
const GROUP_CAT = "7c000000-0000-0000-0000-000000000002";
const CLASS = "fac00000-0000-0000-0000-000000000001";
const PROD = "fae00000-0000-0000-0000-000000000001";
const R = "fab00000-0000-0000-0000-000000000001";
const E = "fab00000-0000-0000-0000-000000000002";
const H = "fab00000-0000-0000-0000-000000000003";
const STU_E = "fa500000-0000-0000-0000-000000000002";
const CLAIMED_PKG = "fa700000-0000-0000-0000-000000000003";
const H_PKG = "fa700000-0000-0000-0000-000000000004";

const parentId = (authu) => `(SELECT id FROM parents WHERE profile_id='${authu}')`;

function teardown() {
  sql(`UPDATE tenants SET referral_enabled=false, referral_discount_type=NULL,
        referral_discount_value=NULL, referral_reward_expiry_days=NULL WHERE id='${T}'`);
  const ppl = `parent_id IN (SELECT id FROM parents WHERE profile_id IN ('${R}','${E}','${H}')) OR product_id='${PROD}'`;
  const refl = `referrer_parent_id IN (SELECT id FROM parents WHERE profile_id IN ('${R}','${E}','${H}'))
                OR referee_parent_id IN (SELECT id FROM parents WHERE profile_id IN ('${R}','${E}','${H}'))`;
  sql(`BEGIN;
       UPDATE parent_packages SET referral_reward_id=NULL WHERE ${ppl};
       UPDATE referrals SET converted_package_id=NULL WHERE ${refl};
       DELETE FROM referral_rewards WHERE parent_id IN (SELECT id FROM parents WHERE profile_id IN ('${R}','${E}','${H}'));
       DELETE FROM referrals WHERE ${refl};
       DELETE FROM parent_packages WHERE ${ppl};
       COMMIT;`);
  sql(`DELETE FROM student_class_enrolments WHERE student_id='${STU_E}' OR class_id='${CLASS}'`);
  sql(`DELETE FROM parent_students WHERE student_id='${STU_E}'`);
  sql(`DELETE FROM students WHERE id='${STU_E}'`);
  for (const u of [R, E, H]) {
    sql(`DELETE FROM parent_tenants WHERE parent_id IN (SELECT id FROM parents WHERE profile_id='${u}')`);
  }
  sql(`DELETE FROM package_products WHERE id='${PROD}'`);
  sql(`DELETE FROM classes WHERE id='${CLASS}'`);
  sql(`DELETE FROM auth.users WHERE id IN ('${R}','${E}','${H}')`);
}

function seedUser(authu, email, name, phone) {
  sql(`INSERT INTO auth.users (instance_id,id,aud,role,email,encrypted_password,
        email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,
        confirmation_token,recovery_token,email_change_token_new,email_change)
       VALUES ('00000000-0000-0000-0000-000000000000','${authu}','authenticated',
        'authenticated','${email}',crypt('x',gen_salt('bf')),now(), /* clock-real: auth.users stamps are real time */
        '{"provider":"email"}','{"full_name":"${name}","role":"parent"}',
        now(),now(),'','','','')`); /* clock-real: auth.users stamps are real time */
  sql(`UPDATE profiles SET phone='+65${phone}' WHERE id='${authu}'`);
  sql(`INSERT INTO parent_tenants (parent_id, tenant_id)
       SELECT id, '${T}' FROM parents WHERE profile_id='${authu}'`);
}

function seed() {
  teardown();
  sql(`UPDATE tenants SET referral_enabled=true, referral_discount_type='percent',
        referral_discount_value=10, referral_reward_expiry_days=14 WHERE id='${T}'`);
  sql(`INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
        location_id, price_per_lesson, tenant_id, category_id)
       SELECT '${CLASS}', co.id, 'Referral Sat', 'saturday', '09:00', '10:00',
              '71000000-0000-0000-0000-000000000001', 40, '${T}', '${GROUP_CAT}'
       FROM coaches co JOIN profiles pr ON pr.id = co.profile_id
       WHERE pr.email = 'coach@swimsync.test'`);
  sql(`INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count,
        rate_per_lesson, validity_months, validity_weeks, is_active)
       VALUES ('${PROD}','${T}','Referral 8 Group','${GROUP_CAT}',8,40,12,4,true)`);

  seedUser(R, "ref-referrer@test.local", "Ref Referrer", "91230101");
  seedUser(E, "ref-referee@test.local", "Ref Referee", "91230102");
  seedUser(H, "ref-household@test.local", "Ref Household", "91230103");

  sql(`INSERT INTO students (id, full_name, date_of_birth, assignment_status, tenant_id, created_by)
       VALUES ('${STU_E}','Referee Kid','2018-01-01','assigned','${T}','${E}')`);
  sql(`INSERT INTO parent_students (parent_id, student_id)
       SELECT id, '${STU_E}' FROM parents WHERE profile_id='${E}'`);
  sql(`INSERT INTO student_class_enrolments (student_id, class_id) VALUES ('${STU_E}','${CLASS}')`);
  sql(`INSERT INTO parent_packages (tenant_id, parent_id, product_id, status, start_date)
       SELECT '${T}', id, '${PROD}', 'active', app_today() - 21
       FROM parents WHERE profile_id='${E}'`);

  sql(`INSERT INTO referrals (tenant_id, referrer_parent_id, referee_parent_id, code_used)
       VALUES ('${T}', ${parentId(R)}, ${parentId(E)}, 'REF-SEEDED')`);
  sql(`INSERT INTO referral_rewards (tenant_id, parent_id, kind, referral_id)
       SELECT '${T}', ${parentId(E)}, 'referee_first', id
       FROM referrals WHERE referee_parent_id = ${parentId(E)}`);
}

const modal = (page, title) =>
  page.locator("div.fixed.inset-0.z-50").filter({ has: page.getByRole("heading", { name: title, exact: true }) });

let pass = 0, fail = 0;
const check = (ok, label, detail = "") => {
  if (ok) { pass++; console.log("  PASS", label); }
  else { fail++; console.log("  FAIL", label, detail ? `\n        ${detail}` : ""); }
};

seed();
const { browser, page } = await launch({ headless: true });

try {
  await loginAdmin(page, "coach@swimsync.test", "password123");

  await page.goto(`${ADMIN}/referrals`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  let text = await page.evaluate(() => document.body.innerText);
  check(/Family referral codes/.test(text), "Referrals page renders", text.slice(0, 300));
  const rCode = sql(`SELECT referral_code FROM parent_tenants
    WHERE parent_id=${parentId(R)} AND tenant_id='${T}'`);
  check(/^REF-[A-Z0-9]{5}$/.test(rCode), "the referrer has a minted REF- code", rCode);
  check(text.includes(rCode), "the Referrals page shows that code", rCode);

  await page.goto(`${ADMIN}/packages`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await tap(page.getByRole("button", { name: "Generate renewal offers" }),
    "Generate renewal offers");
  await untilText(page, "Ref Referee");
  await settles(page, () => /Pays\s*S\$\d/.test(document.body.innerText.replace(/\s+/g, " ")));
  text = await modal(page, "Generate renewal offers").innerText();
  check(/Ref Referee/.test(text), "the referred family is listed", text.slice(0, 600));
  const previewShows288 = /Pays\s*S\$288\.00/.test(text.replace(/\s+/g, " "));
  check(previewShows288,
    "RISK 7: the Generate-all preview shows the DISCOUNTED S$288.00", text.slice(0, 800));

  await tap(page.getByRole("button", { name: /^Create \d+ offer/ }), "Create offers");
  await pollUntil(() => sql(`SELECT EXISTS (SELECT 1 FROM parent_packages
    WHERE parent_id=${parentId(E)} AND status='pending' AND offered_by IS NOT NULL)`) === "t");
  await settles(page, () => [...document.querySelectorAll("button")].some((b) => b.innerText.trim() === "Done"));

  const offerId = sql(`SELECT id FROM parent_packages
    WHERE parent_id=${parentId(E)} AND status='pending' AND offered_by IS NOT NULL`);
  check(/^[0-9a-f-]{36}$/.test(offerId), "an offer row was created for the referee", offerId);
  const payable = sql(`SELECT amount_payable FROM parent_packages WHERE id='${offerId}'`);
  const discount = sql(`SELECT discount_amount FROM parent_packages WHERE id='${offerId}'`);
  check(payable === "288.00" && discount === "32.00",
    "RISK 7: the offer's amount_payable is the discounted 288.00", `payable=${payable} disc=${discount}`);

  const queueText = await modal(page, "Send the renewal links").innerText();
  check(/S\$288\.00/.test(queueText),
    "RISK 7: the WhatsApp queue price equals the preview (S$288.00)", queueText.slice(0, 400));

  const token = sql(`SELECT public_token FROM parent_packages WHERE id='${offerId}'`);
  await page.evaluate(() => { window.open = (url) => { window.openedChat = url; return null; }; });
  await tap(modal(page, "Send the renewal links").getByRole("button", { name: /^Open next chat/ }), "Open next chat");
  const chat = new URL(await page.evaluate(() => window.openedChat ?? "about:blank"));
  const message = chat.searchParams.get("text") ?? "";
  check(chat.pathname === "/6591230102" && message.includes("$288.00") && message.includes(`\n${ADMIN.replace("admin.", "")}/package/${token}\n`),
    "RISK 7: the WhatsApp message itself asks this parent for S$288.00 and links to this offer", `${chat.pathname} ${message}`);
  const payPage = await fetch(`${process.env.SUPABASE_URL ?? "http://127.0.0.1:54321"}/functions/v1/public-package?token=${token}`)
    .then(async (r) => ({ ok: r.ok, ...(await r.json()) })).catch((e) => ({ ok: false, amount: `no answer: ${e.message}` }));
  check(payPage.ok && Number(payPage.amount) === 288,
    "RISK 7: the /package pay page is sent the same price (288)", `ok=${payPage.ok} amount=${payPage.amount}`);

  const done = page.getByRole("button", { name: /^Done$/ });
  if (await done.count()) await done.click();
  await page.goto(`${ADMIN}/packages`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await page.getByRole("row").filter({ hasText: "Ref Referee" })
    .getByRole("button", { name: "Payment received", exact: true }).click();
  await page.waitForTimeout(1000);
  await page.locator("div.rounded-card")
    .filter({ has: page.getByRole("heading", { name: "Confirm payment received?", exact: true }) })
    .getByRole("button", { name: "Payment received", exact: true }).click();
  await pollUntil(() => sql(`SELECT status FROM referrals WHERE referee_parent_id=${parentId(E)}`) === "converted");

  const refStatus = sql(`SELECT status FROM referrals WHERE referee_parent_id=${parentId(E)}`);
  check(refStatus === "converted", "the referral converted on activation", refStatus);
  const referrerReward = sql(`SELECT count(*) FROM referral_rewards
    WHERE parent_id=${parentId(R)} AND kind='referrer' AND status='available'`);
  check(referrerReward === "1", "double-sided: the referrer earned one reward", referrerReward);

  sql(`INSERT INTO referral_rewards (tenant_id, parent_id, kind, referral_id, status)
       VALUES ('${T}', ${parentId(H)}, 'manual', NULL, 'available')`);
  sql(`INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status)
       SELECT '${CLAIMED_PKG}', '${T}', ${parentId(H)}, '${PROD}', 'pending'`);
  sql(`UPDATE parent_packages SET paid_claimed_at=now() /* clock-real: claim_invoice_paid stamps it NOW() */ WHERE id='${CLAIMED_PKG}'`);
  const rewId = sql(`SELECT referral_reward_id FROM parent_packages WHERE id='${CLAIMED_PKG}'`);
  const adminId = sql(`SELECT id FROM profiles WHERE email='coach@swimsync.test'`);
  let voidErr = "";
  try {
    sql(`SET LOCAL ROLE authenticated;
         SET LOCAL "request.jwt.claims" TO '{"sub":"${adminId}","role":"authenticated"}';
         SELECT void_referral_reward('${rewId}', 'x');`);
  } catch (e) {
    voidErr = String(e);
  }
  check(/already paid/.test(voidErr),
    "RISK 6: void is refused on a claimed package", voidErr.slice(0, 160));

  sql(`UPDATE profiles SET phone='+6590000909' WHERE id IN ('${R}','${H}')`);
  sql(`INSERT INTO referrals (tenant_id, referrer_parent_id, referee_parent_id, code_used)
       VALUES ('${T}', ${parentId(R)}, ${parentId(H)}, 'REF-SEEDED')`);
  sql(`INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status)
       SELECT '${H_PKG}', '${T}', ${parentId(H)}, '${PROD}', 'pending'`);
  sql(`UPDATE parent_packages SET status='active', start_date=app_today() WHERE id='${H_PKG}'`);
  const hRefStatus = sql(`SELECT status||':'||COALESCE(void_reason,'') FROM referrals
    WHERE referee_parent_id=${parentId(H)}`);
  check(hRefStatus === "void:same_household",
    "RISK 1: a same-household referral is voided, no reward", hRefStatus);
} finally {
  await browser.close();
  teardown();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
