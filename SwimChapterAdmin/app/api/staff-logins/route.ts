import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/platformGate";
import { settleStaffLogins, type StaffLoginBatch } from "@/lib/staffLogins";

export async function POST(req: NextRequest) {
  const gate = await requirePlatformAdmin(req, "Only the platform admin may check staff logins");
  if (!gate.ok) return gate.response;

  const { tenantId, after, fix } = await req.json();
  if (!tenantId) {
    return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  }

  try {
    return NextResponse.json<StaffLoginBatch>(
      await settleStaffLogins(gate.adminClient, tenantId, {
        fix: fix === true,
        after: typeof after === "string" ? after : null,
      })
    );
  } catch {
    return NextResponse.json(
      { error: "The staff list could not be read. Please try again." },
      { status: 500 }
    );
  }
}
