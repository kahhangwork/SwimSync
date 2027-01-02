import { adminUrlFor } from "@/lib/siteUrls";
import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/platformGate";
import { sendInviteEmail } from "@/lib/inviteEmail";

export type ResendInviteResponse = {
  success: true;
  adminEmail: string;
  emailSent: boolean;
  emailReason: string | null;
  inviteLink: string | null;
};

export async function POST(req: NextRequest) {
  const gate = await requirePlatformAdmin(req, "Only the platform admin may resend an invite");
  if (!gate.ok) return gate.response;
  const { adminClient } = gate;

  const { tenantId } = await req.json();
  if (!tenantId) {
    return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  }

  const { data: tenant } = await adminClient
    .from("tenants")
    .select("id, display_name, join_code, owner_profile_id")
    .eq("id", tenantId)
    .maybeSingle();

  if (!tenant) {
    return NextResponse.json({ error: "No such business" }, { status: 404 });
  }

  const { data: admin } = tenant.owner_profile_id
    ? await adminClient
        .from("profiles")
        .select("id, email, full_name")
        .eq("id", tenant.owner_profile_id)
        .maybeSingle()
    : { data: null };

  if (!admin) {
    return NextResponse.json(
      {
        error:
          "This business has no admin account at all. It cannot be repaired by resending — create the admin, or remove the business.",
      },
      { status: 409 }
    );
  }

  const { data: authUser } = await adminClient.auth.admin.getUserById(admin.id);
  if (authUser?.user?.last_sign_in_at) {
    return NextResponse.json(
      {
        error:
          "That admin has already signed in. Ask them to use “Forgot password” instead — resending an invite to a live account is not a password reset.",
      },
      { status: 409 }
    );
  }

  const { data: link, error: linkErr } =
    await adminClient.auth.admin.generateLink({
      type: "invite",
      email: admin.email,
      options: { redirectTo: `${adminUrlFor(req.url)}/accept-invite` },
    });

  if (linkErr || !link?.properties?.action_link) {
    return NextResponse.json(
      { error: linkErr?.message ?? "Could not generate a fresh invite link" },
      { status: 500 }
    );
  }

  const actionLink = link.properties.action_link;
  const sendResult = await sendInviteEmail({
    apiKey: process.env.RESEND_API_KEY,
    to: admin.email,
    adminName: admin.full_name,
    businessName: tenant.display_name,
    actionLink,
    joinCode: tenant.join_code,
  });

  return NextResponse.json<ResendInviteResponse>({
    success: true,
    adminEmail: admin.email,
    emailSent: sendResult.sent,
    emailReason: sendResult.reason ?? null,
    inviteLink: sendResult.sent ? null : actionLink,
  });
}
