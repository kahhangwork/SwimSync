import { adminUrlFor } from "@/lib/siteUrls";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.overrides";
import { sendInviteEmail } from "@/lib/inviteEmail";
import { mintStaffInvitation } from "@/lib/staffInvitation";

export type ProvisionTenantResponse = {
  success: true;
  tenantId: string;
  joinCode: string;
  slug: string;
  adminEmail: string;
  emailSent: boolean;
  emailReason: string | null;
  inviteLink: string | null;
};

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const token = authHeader?.replace("Bearer ", "") ?? "";

  const callerClient = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${token}` } } }
  );

  const { data: userData } = await callerClient.auth.getUser(token);
  if (!userData.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const adminClient = createAdminClient();
  const { data: profile } = await adminClient
    .from("profiles")
    .select("role")
    .eq("id", userData.user.id)
    .single();

  if (profile?.role !== "platform_admin") {
    return NextResponse.json(
      { error: "Only the platform admin may create a business" },
      { status: 403 }
    );
  }

  const { businessName, adminName, adminEmail, isCoach } = await req.json();

  if (!businessName?.trim() || !adminName?.trim() || !adminEmail?.trim()) {
    return NextResponse.json(
      { error: "businessName, adminName and adminEmail are required" },
      { status: 400 }
    );
  }

  const email = String(adminEmail).trim().toLowerCase();

  const { data: existing } = await adminClient
    .from("profiles")
    .select("id, tenant_id, role")
    .eq("email", email)
    .maybeSingle();

  if (existing) {
    return NextResponse.json(
      {
        error:
          existing.role === "tenant_admin"
            ? "That email already administers a business. Use Resend invite on its row instead of creating a new one."
            : "That email is already in use by another SwimChapter account.",
        existingTenantId: existing.tenant_id ?? null,
      },
      { status: 409 }
    );
  }

  const { data: provRaw, error: provErr } = await callerClient
    .rpc("provision_tenant", {
      p_display_name: businessName.trim(),
    })
    .select()
    .single();

  const provisioned = provRaw as {
    tenant_id: string;
    slug: string;
    join_code: string;
  } | null;

  if (provErr || !provisioned) {
    return NextResponse.json(
      { error: provErr?.message ?? "Could not create the business" },
      { status: 500 }
    );
  }

  const tenantId = provisioned.tenant_id;
  const joinCode = provisioned.join_code;

  try {
    const invitation = await mintStaffInvitation(adminClient, {
      email,
      role: "tenant_admin",
      tenantId,
      isCoach: Boolean(isCoach),
      createdBy: userData.user.id,
    });
    if (!invitation.ok) throw new Error(invitation.error);

    const { data: link, error: linkErr } =
      await adminClient.auth.admin.generateLink({
        type: "invite",
        email,
        options: {
          data: {
            invitation_nonce: invitation.nonce,
            role: "tenant_admin",
            full_name: adminName.trim(),
            tenant_id: tenantId,
            is_coach: Boolean(isCoach),
          },
          redirectTo: `${adminUrlFor(req.url)}/accept-invite`,
        },
      });

    if (linkErr || !link?.properties?.action_link) {
      throw new Error(linkErr?.message ?? "Could not generate an invite link");
    }

    const actionLink = link.properties.action_link;

    const sendResult = await sendInviteEmail({
      apiKey: process.env.RESEND_API_KEY,
      to: email,
      adminName: adminName.trim(),
      businessName: businessName.trim(),
      actionLink,
      joinCode,
    });

    return NextResponse.json<ProvisionTenantResponse>({
      success: true,
      tenantId,
      joinCode,
      slug: provisioned.slug,
      adminEmail: email,
      emailSent: sendResult.sent,
      emailReason: sendResult.reason ?? null,
      inviteLink: sendResult.sent ? null : actionLink,
    });
  } catch (e) {
    await adminClient.from("tenants").delete().eq("id", tenantId);
    return NextResponse.json(
      {
        error: `Could not invite the admin, so the business was not created: ${
          (e as Error).message
        }`,
      },
      { status: 500 }
    );
  }
}
