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

  if (!(await isPureAdmin(adminClient, profileId))) {
    return NextResponse.json(
      {
        error:
          "This admin is also a coach — remove their admin role instead of deleting the account.",
      },
      { status: 400 }
    );
  }

  const { error: banErr } = await adminClient.auth.admin.updateUserById(
    profileId,
    { ban_duration: BAN_FOREVER }
  );
  if (banErr) {
    return NextResponse.json(
      { error: `Could not lock the account before deleting: ${banErr.message}` },
      { status: 500 }
    );
  }

  const { error: rpcErr } = await callerClient.rpc("prepare_admin_delete", {
    p_profile_id: profileId,
  });
  if (rpcErr) {
    await adminClient.auth.admin.updateUserById(profileId, {
      ban_duration: "none",
    });
    return NextResponse.json({ error: rpcErr.message }, { status: 400 });
  }

  const { error: delErr } = await adminClient.auth.admin.deleteUser(profileId);
  if (delErr) {
    return NextResponse.json(
      {
        error:
          "The account is locked but not yet deleted — press Delete again to finish.",
      },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true });
}
