import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/platformGate";
import { settleStaffLogins, type StaffLoginBatch } from "@/lib/staffLogins";

export async function POST(req: NextRequest) {
  const gate = await requirePlatformAdmin(req, "Only the platform admin may unsuspend a business");
  if (!gate.ok) return gate.response;
  const { adminClient, callerClient } = gate;

  const { tenantId, batched } = await req.json();
  if (!tenantId) {
    return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  }

  const { error: rpcErr } = await callerClient.rpc("unsuspend_tenant", {
    p_tenant_id: tenantId,
  });
  if (rpcErr) {
    return NextResponse.json({ error: rpcErr.message }, { status: 400 });
  }

  try {
    const batch = await settleStaffLogins(adminClient, tenantId, { fix: true });
    if (batched !== true && (batch.suspended || batch.next || !batch.rows.every((row) => row.verified))) {
      return NextResponse.json(
        {
          error:
            "The business was unsuspended, but some staff logins are not finished. " +
            "Reload the page, then choose Check staff logins from the business's menu.",
        },
        { status: 500 }
      );
    }
    return NextResponse.json<StaffLoginBatch>(batch);
  } catch {
    return NextResponse.json(
      {
        error:
          "The business was unsuspended, but its staff logins could not be checked. " +
          "Choose Check staff logins from the business's menu to finish.",
      },
      { status: 500 }
    );
  }
}
