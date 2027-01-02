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

  const { error: rpcErr } = await callerClient.rpc("deactivate_admin", {
    p_profile_id: profileId,
  });
  if (rpcErr) {
    return NextResponse.json({ error: rpcErr.message }, { status: 400 });
  }

  const login = await settleStaffLogin(adminClient, tenantId, profileId);
  if (login && !login.adminDisabled) {
    return NextResponse.json(
      { error: "Someone else changed this admin's access at the same time. Reload the page to see it now." },
      { status: 409 }
    );
  }
  if (!login?.verified) {
    return NextResponse.json(
      {
        error:
          "Admin access was suspended, but their login could not be confirmed — press Deactivate again to finish.",
      },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, banned: login.expected === "blocked" });
}
