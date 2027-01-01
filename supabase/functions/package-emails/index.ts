
import { createClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../_shared/database.overrides.ts";
import type { CallerDb, ServiceDb } from "../_shared/clientBrands.ts";
import { withCors } from "../_shared/cors.ts";
import { appUrlFrom } from "../_shared/appUrl.ts";
import * as repo from "./dao/packageEmails.repo.ts";
import { getCallerUser } from "./dao/packageEmails.rpc.ts";
import { areaAdmin } from "./domain/areaAdmin.ts";
import {
  authorizePackageEmail,
  buildReferralRewardHtml,
  buildReferralRewardSubject,
  sendPackageEmail,
} from "./domain/email.ts";
import {
  packageEmailContent,
  packageEmailData,
  packageEmailParties,
  referralRewardEmail,
} from "./domain/packageEmailMapping.ts";


const APP_URL = appUrlFrom(Deno.env.get("APP_URL"));

Deno.serve(withCors(async (req) => {
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });

  try {
    const body = await req.json().catch(() => ({}));
    const { type, package_id, reward_id, invoice_id } = body;
    if (
      (type !== "requested" && type !== "confirmed" && type !== "offered" &&
        type !== "referral_reward") ||
      (type === "referral_reward"
        ? typeof (invoice_id ?? reward_id) !== "string"
        : typeof package_id !== "string")
    ) {
      return respond({ sent: false, reason: "bad request" }, 400);
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const anon = createClient<Database>(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    ) as CallerDb;
    const { data: userRes } = await getCallerUser(anon);
    const caller = userRes?.user;
    if (!caller) return respond({ sent: false, reason: "unauthorized" }, 401);

    const svc = createClient<Database>(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    ) as ServiceDb;

    if (type === "referral_reward") {
      const { data: reward, error: rewardError } = invoice_id
        ? await repo.readRewardEarnedBy(svc, invoice_id)
        : await repo.readReferralReward(svc, reward_id);
      if (rewardError) return respond({ sent: false, reason: "reward not readable" }, 500);
      if (!reward && invoice_id) return respond({ sent: false, reason: "no reward earned" });
      if (!reward) return respond({ sent: false, reason: "not found" }, 404);

      const isAdmin = await areaAdmin(anon, reward.tenant_id as string, invoice_id ? "billing" : "packages");
      if (
        !authorizePackageEmail(
          "referral_reward",
          { status: "", offeredBy: null, parentProfileId: null,
            tenantId: reward.tenant_id as string },
          { id: caller.id, isAdminOfTenant: isAdmin === true, profileTenantId: null },
        )
      ) {
        return respond({ sent: false, reason: "not allowed" }, 403);
      }

      if (!reward.tenants?.referral_enabled) return respond({ sent: false, reason: "referrals are off" });

      const { to: rTo, data: rData } = referralRewardEmail(reward);
      const result = await sendPackageEmail({
        apiKey: Deno.env.get("RESEND_API_KEY"),
        to: rTo,
        subject: buildReferralRewardSubject(rData),
        html: buildReferralRewardHtml(rData),
        fromName: rData.businessName,
      });
      if (!result.sent) console.log(`referral reward email not sent: ${result.reason}`);
      return respond(result);
    }

    const { data: pkg } = await repo.readPackage(svc, package_id);
    if (!pkg) return respond({ sent: false, reason: "not found" }, 404);

    const { parent, tenant, parentProfile, to } = packageEmailParties(pkg);

    let isAdminOfTenant = false;
    let profileTenantId: string | null = null;
    if (type === "offered") {
      const isAdmin = await areaAdmin(anon, pkg.tenant_id as string, "packages");
      isAdminOfTenant = isAdmin === true;
    } else if (type === "confirmed") {
      const { data: callerProfile } = await repo.readCallerTenant(svc, caller);
      profileTenantId = callerProfile?.tenant_id ?? null;
    }
    if (
      !authorizePackageEmail(
        type,
        {
          status: pkg.status as string,
          offeredBy: (pkg.offered_by as string | null) ?? null,
          parentProfileId: parent?.profile_id ?? null,
          tenantId: pkg.tenant_id as string,
        },
        { id: caller.id, isAdminOfTenant, profileTenantId },
      )
    ) {
      return respond({ sent: false, reason: "not allowed" }, 403);
    }

    const data = packageEmailData(pkg, parentProfile, tenant, APP_URL);
    const { subject, html } = packageEmailContent(type, data);

    const result = await sendPackageEmail({
      apiKey: Deno.env.get("RESEND_API_KEY"),
      to,
      subject,
      html,
      fromName: data.businessName,
    });

    if (!result.sent) console.log(`package email not sent: ${result.reason}`);
    return respond(result);
  } catch (e) {
    console.log(`package-emails error: ${(e as Error).message}`);
    return respond({ sent: false, reason: "internal" });
  }
}));
