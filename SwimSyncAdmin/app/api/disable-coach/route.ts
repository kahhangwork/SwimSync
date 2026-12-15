import { NextRequest, NextResponse } from "next/server";
import { requireArea, BAN_FOREVER } from "@/lib/adminManagementGate";

export async function POST(req: NextRequest) {
  const gate = await requireArea(req, "operations", "edit");
  if (!gate.ok) return gate.response;
  const { adminClient, callerClient } = gate;

  const { coachId, replacementCoachId } = await req.json();
  if (!coachId) {
    return NextResponse.json({ error: "coachId is required" }, { status: 400 });
  }

  const { error: rpcErr } = await callerClient.rpc("disable_coach", {
    p_coach_id: coachId,
    p_replacement_coach_id: replacementCoachId ?? null,
  });
  if (rpcErr) {
    return NextResponse.json({ error: rpcErr.message }, { status: 400 });
  }

  const { data: coach } = await adminClient
    .from("coaches")
    .select("profile_id")
    .eq("id", coachId)
    .single();
  const profileId = coach?.profile_id;
  if (!profileId) {
    return NextResponse.json({ success: true, banned: false });
  }
  const { data: profile } = await adminClient
    .from("profiles")
    .select("role")
    .eq("id", profileId)
    .single();
  if (profile?.role !== "coach") {
    return NextResponse.json({ success: true, banned: false });
  }

  const { error: banErr } = await adminClient.auth.admin.updateUserById(
    profileId,
    { ban_duration: BAN_FOREVER }
  );

  const { data: after } = await adminClient.auth.admin.getUserById(profileId);
  const bannedUntil = (after?.user as { banned_until?: string } | undefined)
    ?.banned_until;
  const banStuck = !!bannedUntil && new Date(bannedUntil) > new Date();

  if (banErr || !banStuck) {
    return NextResponse.json(
      {
        error:
          "The coach was disabled, but blocking their login failed — press Disable again to finish.",
      },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, banned: true });
}
