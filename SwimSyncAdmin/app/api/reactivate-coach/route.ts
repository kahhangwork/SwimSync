import { NextRequest, NextResponse } from "next/server";
import { requireArea } from "@/lib/adminManagementGate";

export async function POST(req: NextRequest) {
  const gate = await requireArea(req, "operations", "edit");
  if (!gate.ok) return gate.response;
  const { adminClient, callerClient } = gate;

  const { coachId } = await req.json();
  if (!coachId) {
    return NextResponse.json({ error: "coachId is required" }, { status: 400 });
  }

  const { error: rpcErr } = await callerClient.rpc("reactivate_coach", {
    p_coach_id: coachId,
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
  const { data: profile } = profileId
    ? await adminClient.from("profiles").select("role").eq("id", profileId).single()
    : { data: null };

  if (profileId && profile?.role === "coach") {
    const { error: unbanErr } = await adminClient.auth.admin.updateUserById(
      profileId,
      { ban_duration: "none" }
    );

    const { data: after } = await adminClient.auth.admin.getUserById(profileId);
    const bannedUntil = (after?.user as { banned_until?: string } | undefined)
      ?.banned_until;
    const stillBanned = !!bannedUntil && new Date(bannedUntil) > new Date();

    if (unbanErr || stillBanned) {
      return NextResponse.json(
        {
          error:
            "The coach was reactivated, but their login is still blocked — press Reactivate again to finish.",
        },
        { status: 500 }
      );
    }
  }

  return NextResponse.json({ success: true });
}
