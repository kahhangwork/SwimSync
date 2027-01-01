import { adminUrlFor } from "@/lib/siteUrls";
import { contactNumber, phoneError } from "@/lib/contactPhone";
import { NextRequest, NextResponse } from "next/server";
import { requireArea } from "@/lib/adminManagementGate";
import { sendCoAdminInviteEmail } from "@/lib/coAdminInviteEmail";
import { mintStaffInvitation } from "@/lib/staffInvitation";

export async function POST(req: NextRequest) {
  const gate = await requireArea(req, "admins", "edit");
  if (!gate.ok) return gate.response;
  const { tenantId, adminClient, callerId, callerClient } = gate;

  const { name, email: rawEmail, phone: rawPhone, isCoach, roleId } = await req.json();
  const phone = typeof rawPhone === "string" ? contactNumber(rawPhone) : null;
  if (rawPhone != null && (typeof rawPhone !== "string" || (rawPhone.trim() && !phone))) {
    return NextResponse.json({error:phoneError},{status:400});
  }
  if (!name?.trim() || !rawEmail?.trim()) {
    return NextResponse.json(
      { error: "name and email are required" },
      { status: 400 }
    );
  }
  const email = String(rawEmail).trim().toLowerCase();

  if (!roleId) {
    return NextResponse.json({ error: "Choose a role for the new admin." }, { status: 400 });
  }
  const { data: mayAssign } = await callerClient.rpc("can_assign_role", { p_role_id: roleId });
  if (mayAssign !== true) {
    return NextResponse.json(
      { error: "You can only give a role that is no stronger than your own." },
      { status: 403 }
    );
  }

  const { data: existing } = await adminClient
    .from("profiles")
    .select("id, role, tenant_id")
    .eq("email", email)
    .maybeSingle();

  if (existing) {
    return NextResponse.json(
      {
        error:
          existing.role === "tenant_admin" && existing.tenant_id === tenantId
            ? "That email is already one of your admins. If their invite never arrived, use Resend invite on their row."
            : "That email is already in use by another SwimChapter account.",
      },
      { status: 409 }
    );
  }

  const { data: tenant } = await adminClient
    .from("tenants")
    .select("display_name")
    .eq("id", tenantId)
    .single();

  const invitation = await mintStaffInvitation(adminClient, {
    email,
    role: "tenant_admin",
    tenantId,
    isCoach: Boolean(isCoach),
    createdBy: callerId,
    adminRoleId: roleId,
  });
  if (!invitation.ok) {
    return NextResponse.json({ error: invitation.error }, { status: 500 });
  }

  const { data: link, error: linkErr } =
    await adminClient.auth.admin.generateLink({
      type: "invite",
      email,
      options: {
        data: {
          invitation_nonce: invitation.nonce,
          role: "tenant_admin",
          full_name: name.trim(),
          tenant_id: tenantId,
          is_coach: Boolean(isCoach),
        },
        redirectTo: `${adminUrlFor(req.url)}/accept-invite`,
      },
    });

  if (linkErr || !link?.properties?.action_link) {
    return NextResponse.json(
      { error: linkErr?.message ?? "Could not generate an invite link" },
      { status: 500 }
    );
  }

  let phoneSaved=true;
  if (phone?.trim()) {
    const {error: phoneFailure} = await adminClient
      .from("profiles")
      .update({ phone: phone.trim() })
      .eq("email", email).select("id").single();
    phoneSaved=!phoneFailure;
  }

  const sendResult = await sendCoAdminInviteEmail({
    apiKey: process.env.RESEND_API_KEY,
    to: email,
    adminName: name.trim(),
    businessName: tenant?.display_name ?? "your business",
    actionLink: link.properties.action_link,
  });

  return NextResponse.json({
    success: true,
    adminEmail: email,
    phoneSaved,
    emailSent: sendResult.sent,
    emailReason: sendResult.reason ?? null,
    inviteLink: sendResult.sent ? null : link.properties.action_link,
  });
}
