import { NextRequest, NextResponse } from "next/server";
import { requireArea, refuseOwnerTarget, isPureAdmin, BAN_FOREVER } from "@/lib/adminManagementGate";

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

  const { error: rpcErr } = await callerClient.rpc("deactivate_admin", {
    p_profile_id: profileId,
  });
  if (rpcErr) {
    return NextResponse.json({ error: rpcErr.message }, { status: 400 });
  }

  const pure = await isPureAdmin(adminClient, profileId);
  if (!pure) {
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
          "Admin access was suspended, but blocking their login failed — press Deactivate again to finish.",
      },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, banned: true });
}
