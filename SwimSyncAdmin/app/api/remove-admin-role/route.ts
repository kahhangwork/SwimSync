import { NextRequest, NextResponse } from "next/server";
import { requireArea, refuseOwnerTarget } from "@/lib/adminManagementGate";
import { settleStaffLogin } from "@/lib/staffLogins";

export async function POST(req: NextRequest) {
  const gate = await requireArea(req, "admins", "edit");
  if (!gate.ok) return gate.response;
  const { adminClient, callerClient, tenantId } = gate;

  const { profileId } = await req.json();
  if (!profileId) {
    return NextResponse.json({ error: "profileId is required" }, { status: 400 });
  }
  const ownerRefusal = refuseOwnerTarget(gate, profileId);
  if (ownerRefusal) return ownerRefusal;

  const { error: rpcErr } = await callerClient.rpc("remove_admin_role", {
    p_profile_id: profileId,
  });
  if (rpcErr) {
    return NextResponse.json({ error: rpcErr.message }, { status: 400 });
  }

  const login = await settleStaffLogin(adminClient, tenantId, profileId);
  if (!login?.verified) {
    return NextResponse.json({
      success: true,
      warning:
        "Their admin role was removed, but their login could not be confirmed. Ask SwimChapter support to check it.",
    });
  }

  return NextResponse.json({ success: true });
}
