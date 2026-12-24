import { contactNumber, phoneError } from "@/lib/contactPhone";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.overrides";
import { mintStaffInvitation } from "@/lib/staffInvitation";

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const token = authHeader?.replace("Bearer ", "") ?? "";

  const callerClient = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
  const { data: userData } = await callerClient.auth.getUser(token);
  if (!userData.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const adminClient = createAdminClient();
  const { data: profile } = await adminClient
    .from("profiles")
    .select("role, tenant_id")
    .eq("id", userData.user.id)
    .single();

  if (profile?.role !== "tenant_admin") {
    return NextResponse.json(
      {
        error:
          profile?.role === "platform_admin"
            ? "A platform admin belongs to no business, so there is no business to add this coach to. Ask that business's own admin to add them."
            : "Forbidden",
      },
      { status: 403 }
    );
  }

  const asCaller = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${token}` } } }
  );
  const { data: mayAddCoach } = await asCaller.rpc("has_admin_area", {
    p_tenant: profile!.tenant_id,
    p_area: "operations",
    p_level: "edit",
  });
  if (mayAddCoach !== true) {
    return NextResponse.json({ error: "Your role doesn't include adding coaches." }, { status: 403 });
  }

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
    tenantId: profile!.tenant_id!,
    createdBy: userData.user.id,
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
        tenant_id: profile!.tenant_id,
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
