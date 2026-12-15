import { randomBytes } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.overrides";

export async function mintStaffInvitation(
  adminClient: SupabaseClient<Database>,
  invite: {
    email: string;
    role: "coach" | "tenant_admin";
    tenantId: string;
    isCoach?: boolean;
    createdBy?: string | null;
    adminRoleId?: string | null;
  },
): Promise<{ ok: true; nonce: string } | { ok: false; error: string }> {
  const nonce = randomBytes(32).toString("hex");
  const { error } = await adminClient.from("staff_invitations").insert({
    nonce,
    email: invite.email.trim().toLowerCase(),
    role: invite.role,
    tenant_id: invite.tenantId,
    is_coach: Boolean(invite.isCoach),
    created_by: invite.createdBy ?? null,
    admin_role_id: invite.adminRoleId ?? null,
  });
  if (error) return { ok: false, error: `Could not create the invitation: ${error.message}` };
  return { ok: true, nonce };
}
