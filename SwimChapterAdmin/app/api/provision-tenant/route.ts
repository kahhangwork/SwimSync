import { adminUrlFor } from "@/lib/siteUrls";
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/platformGate";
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
  const gate = await requirePlatformAdmin(req, "Only the platform admin may create a business");
  if (!gate.ok) return gate.response;
  const { adminClient, callerClient } = gate;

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
      createdBy: gate.callerId,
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
