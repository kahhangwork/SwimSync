import { NextRequest, NextResponse } from "next/server";
import { requireArea, refuseOwnerTarget, isPureAdmin, BAN_FOREVER } from "@/lib/adminManagementGate";
import { settleStaffLogin } from "@/lib/staffLogins";

const UNSURE = " Their login could not be confirmed. Ask SwimChapter support to check it.";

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

  const { data: target, error: targetErr } = await adminClient
    .from("profiles")
    .select("id")
    .eq("id", profileId)
    .eq("tenant_id", tenantId)
    .eq("role", "tenant_admin")
    .maybeSingle();
  if (targetErr) {
    return NextResponse.json({ error: "This admin could not be read. Please try again." }, { status: 500 });
  }
  if (!target) {
    return NextResponse.json({ error: "not an admin of your business" }, { status: 400 });
  }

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
    const login = await settleStaffLogin(adminClient, tenantId, profileId);
    return NextResponse.json(
      {
        error:
          `Could not lock the account before deleting: ${banErr.message}` + (login?.verified ? "" : UNSURE),
      },
      { status: 500 }
    );
  }

  const { error: rpcErr } = await callerClient.rpc("prepare_admin_delete", {
    p_profile_id: profileId,
  });
  if (rpcErr) {
    const login = await settleStaffLogin(adminClient, tenantId, profileId);
    return NextResponse.json(
      { error: rpcErr.message + (login?.verified ? "" : UNSURE) },
      { status: 400 }
    );
  }

  const { error: offErr } = await callerClient.rpc("deactivate_admin", { p_profile_id: profileId });
  if (offErr) {
    const login = await settleStaffLogin(adminClient, tenantId, profileId);
    return NextResponse.json(
      { error: `The account was not deleted: ${offErr.message}` + (login?.verified ? "" : UNSURE) },
      { status: 500 }
    );
  }

  const { error: delErr } = await adminClient.auth.admin.deleteUser(profileId);
  if (delErr) {
    const login = await settleStaffLogin(adminClient, tenantId, profileId);
    if (!login?.verified || !login.adminDisabled) {
      return NextResponse.json(
        { error: "The account may not have been deleted." + UNSURE },
        { status: 500 }
      );
    }
    return NextResponse.json(
      {
        error:
          "The account is deactivated but not yet deleted — press Delete again to finish.",
      },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true });
}
