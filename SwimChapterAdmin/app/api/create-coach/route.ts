import { contactNumber, phoneError } from "@/lib/contactPhone";
import { NextRequest, NextResponse } from "next/server";
import { requireArea } from "@/lib/adminManagementGate";
import { mintStaffInvitation } from "@/lib/staffInvitation";

export async function POST(req: NextRequest) {
  const gate = await requireArea(req, "operations", "edit", {
    noArea: "Your role doesn't include adding coaches.",
    noSchool: "A platform admin belongs to no business, so there is no business to add this coach to. Ask that business's own admin to add them.",
  });
  if (!gate.ok) return gate.response;
  const { adminClient, callerId, tenantId } = gate;

  const { name, email, phone: rawPhone, password } = await req.json();
  const phone = typeof rawPhone === "string" ? contactNumber(rawPhone) : null;
  if (rawPhone != null && (typeof rawPhone !== "string" || (rawPhone.trim() && !phone))) {
    return NextResponse.json({error:phoneError},{status:400});
  }
  if (!name || !email || !password) {
    return NextResponse.json(
      { error: "name, email and password are required" },
      { status: 400 }
    );
  }

  const invitation = await mintStaffInvitation(adminClient, {
    email,
    role: "coach",
    tenantId,
    createdBy: callerId,
  });
  if (!invitation.ok) {
    return NextResponse.json({ error: invitation.error }, { status: 500 });
  }

  const { data: newUser, error: createError } =
    await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        invitation_nonce: invitation.nonce,
        role: "coach",
        full_name: name,
        tenant_id: tenantId,
      },
    });

  if (createError || !newUser.user) {
    return NextResponse.json(
      { error: createError?.message ?? "Failed to create user" },
      { status: 500 }
    );
  }

  const userId = newUser.user.id;

  if (phone) {
    const {error: phoneFailure} = await adminClient
      .from("profiles")
      .update({ phone })
      .eq("id", userId).select("id").single();
    if (phoneFailure) {
      return NextResponse.json({
        accountCreated: true,
        phoneSaved: false,
        error: "Coach created. The phone number was not saved. Contact support to add it. Do not create the coach again.",
      }, { status: 500 });
    }
  }

  return NextResponse.json({ success: true });
}
