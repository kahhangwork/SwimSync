import { NextRequest, NextResponse } from "next/server";
import { requireArea, refuseOwnerTarget, isPureAdmin } from "@/lib/adminManagementGate";

export async function POST(req: NextRequest) {
  const gate = await requireArea(req, "admins", "edit");
  if (!gate.ok) return gate.response;
  const { adminClient, callerClient } = gate;

  const { profileId } = await req.json();
  if (!profileId) {
    return NextResponse.json({ error: "profileId is required" }, { status: 400 });
  }
  const ownerRefusal = refuseOwnerTarget(gate, profileId);
  if (ownerRefusal) return ownerRefusal;

  const { error: rpcErr } = await callerClient.rpc("reactivate_admin", {
    p_profile_id: profileId,
  });
  if (rpcErr) {
    return NextResponse.json({ error: rpcErr.message }, { status: 400 });
  }

  if (await isPureAdmin(adminClient, profileId)) {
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
            "Admin access was restored, but their login is still blocked — press Reactivate again to finish.",
        },
        { status: 500 }
      );
    }
  }

  return NextResponse.json({ success: true });
}
