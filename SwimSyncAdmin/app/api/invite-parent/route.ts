import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.overrides";
import { sendParentInviteEmail } from "@/lib/parentInviteEmail";

export async function POST(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "") ?? "";

  const callerClient = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${token}` } } }
  );

  const { data: userData } = await callerClient.auth.getUser(token);
  if (!userData.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { student_id, email: rawEmail } = await req.json();
  if (!student_id || !rawEmail?.trim()) {
    return NextResponse.json(
      { error: "student_id and email are required" },
      { status: 400 }
    );
  }
  const email = String(rawEmail).trim().toLowerCase();

  const adminClient = createAdminClient();

  const { data: student } = await adminClient
    .from("students")
    .select("id, full_name, tenant_id, provisional_contact_name, tenants(display_name)")
    .eq("id", student_id)
    .maybeSingle();

  if (!student) {
    return NextResponse.json({ error: "Student not found" }, { status: 404 });
  }

  const businessName =
    (student.tenants as { display_name?: string } | null)?.display_name ??
    "Your coach";

  const { count: lessonsRecorded } = await adminClient
    .from("attendance")
    .select("id", { count: "exact", head: true })
    .eq("student_id", student_id)
    .in("status", ["present", "trial_paid"]);

  const { data: existingProfile } = await adminClient
    .from("profiles")
    .select("id, role")
    .eq("email", email)
    .maybeSingle();

  if (existingProfile) {
    if (existingProfile.role !== "parent") {
      return NextResponse.json(
        { error: "That email belongs to a coach or admin account, not a parent." },
        { status: 409 }
      );
    }
    const { error: linkErr } = await callerClient.rpc("link_invited_parent", {
      p_profile_id: existingProfile.id,
      p_student_id: student_id,
    });
    if (linkErr) {
      return NextResponse.json({ error: linkErr.message }, { status: 400 });
    }

    const { data: authUser } = await adminClient.auth.admin.getUserById(
      existingProfile.id
    );
    const hasSignedIn = Boolean(authUser?.user?.last_sign_in_at);

    if (hasSignedIn) {
      return NextResponse.json({
        success: true,
        emailed: false,
        alreadyRegistered: true,
        message: `${email} already has a SwimSync account — ${student.full_name} has been added to it. No invite was sent; they can sign in as usual.`,
      });
    }

    const { data: relink, error: relinkErr } =
      await adminClient.auth.admin.generateLink({
        type: "invite",
        email,
        options: {
          redirectTo: `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:8081"}/accept-invite`,
        },
      });

    if (relinkErr || !relink?.properties?.action_link) {
      return NextResponse.json(
        { error: relinkErr?.message ?? "Could not generate a fresh invite link" },
        { status: 500 }
      );
    }

    const resent = await sendParentInviteEmail({
      apiKey: process.env.RESEND_API_KEY,
      to: email,
      businessName,
      studentName: student.full_name,
      actionLink: relink.properties.action_link,
      lessonsRecorded: lessonsRecorded ?? 0,
    });

    return NextResponse.json({
      success: true,
      resent: true,
      emailed: resent.sent,
      emailReason: resent.reason ?? null,
      invite_link: resent.sent ? null : relink.properties.action_link,
      message: resent.sent
        ? `Invite re-sent to ${email}.`
        : `No email was sent (no mail key configured).`,
    });
  }

  const { data: link, error: linkGenErr } =
    await adminClient.auth.admin.generateLink({
      type: "invite",
      email,
      options: {
        data: {
          role: "parent",
          full_name: (student.provisional_contact_name ?? "").trim(),
        },
        redirectTo: `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:8081"}/accept-invite`,
      },
    });

  if (linkGenErr || !link?.user?.id || !link?.properties?.action_link) {
    return NextResponse.json(
      { error: linkGenErr?.message ?? "Could not generate an invite link" },
      { status: 500 }
    );
  }

  const newUserId = link.user.id;

  const { error: rpcErr } = await callerClient.rpc("link_invited_parent", {
    p_profile_id: newUserId,
    p_student_id: student_id,
  });

  if (rpcErr) {
    await adminClient.auth.admin.deleteUser(newUserId);
    return NextResponse.json(
      { error: `Could not link the child, so no invite was sent: ${rpcErr.message}` },
      { status: 400 }
    );
  }

  const actionLink = link.properties.action_link;

  const sendResult = await sendParentInviteEmail({
    apiKey: process.env.RESEND_API_KEY,
    to: email,
    businessName,
    studentName: student.full_name,
    actionLink,
    lessonsRecorded: lessonsRecorded ?? 0,
  });

  return NextResponse.json({
    success: true,
    emailed: sendResult.sent,
    emailReason: sendResult.reason ?? null,
    invite_link: sendResult.sent ? null : actionLink,
  });
}
