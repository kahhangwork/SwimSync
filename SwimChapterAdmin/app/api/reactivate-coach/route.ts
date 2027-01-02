import { NextRequest, NextResponse } from "next/server";
import { requireArea } from "@/lib/adminManagementGate";
import { settleStaffLogin } from "@/lib/staffLogins";

export async function POST(req: NextRequest) {
  const gate = await requireArea(req, "operations", "edit");
  if (!gate.ok) return gate.response;
  const { adminClient, callerClient, tenantId } = gate;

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
  const login = coach && (await settleStaffLogin(adminClient, tenantId, coach.profile_id));
  if (login && (login.expected === "blocked" || login.coach !== "active")) {
    return NextResponse.json(
      { error: "Someone else changed this coach's access at the same time. Reload the page to see it now." },
      { status: 409 }
    );
  }
  if (!login?.verified) {
    return NextResponse.json(
      {
        error:
          "The coach was reactivated, but their login could not be confirmed — press Reactivate again to finish.",
      },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true });
}
