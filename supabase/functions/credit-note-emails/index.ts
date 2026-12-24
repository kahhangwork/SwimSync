
import { createClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../_shared/database.overrides.ts";
import type { CallerDb, ServiceDb } from "../_shared/clientBrands.ts";
import { withCors } from "../_shared/cors.ts";
import * as rpc from "./dao/creditNotes.rpc.ts";
import {
  fetchBalances,
  fetchTenantSuspended,
  findEmailedInvoiceItemIds,
  findSpentNoteIds,
  findUnsentById,
  findUnsentBySession,
  resendSender,
  sendNotes,
} from "./domain/notes.ts";
import { authorizeCreditNoteEmail, canEmailForTenant } from "./domain/email.ts";

Deno.serve(withCors(async (req) => {
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });

  try {
    const body = await req.json().catch(() => ({}));
    const { lesson_session_id, credit_note_id } = body ?? {};

    const mode: "session" | "note" | null =
      typeof lesson_session_id === "string" && credit_note_id == null
        ? "session"
        : typeof credit_note_id === "string" && lesson_session_id == null
        ? "note"
        : null;
    if (!mode) return respond({ sent: 0, reason: "bad request" }, 400);

    const authHeader = req.headers.get("Authorization") ?? "";
    const anon = createClient<Database>(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    ) as CallerDb;
    const { data: userRes } = await rpc.getCallerUser(anon);
    if (!userRes?.user) return respond({ sent: 0, reason: "unauthorized" }, 401);

    const svc = createClient<Database>(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    ) as ServiceDb;

    let tenantId: string;
    let candidates;

    if (mode === "session") {
      const { data: sessionTenant } = await rpc.sessionTenant(anon, lesson_session_id);
      if (typeof sessionTenant !== "string") {
        return respond({ sent: 0, reason: "not found" }, 404);
      }
      tenantId = sessionTenant;

      const [{ data: isMain }, { data: isPlatform }, { data: hasOps }, { data: hasBilling }] = await Promise.all([
        rpc.coachIsMainOnSession(anon, lesson_session_id),
        rpc.isPlatformAdmin(anon),
        rpc.hasOperationsEdit(anon, tenantId),
        rpc.hasBillingEdit(anon, tenantId),
      ]);
      const isAdmin = isPlatform === true || hasOps === true || hasBilling === true;
      if (
        !authorizeCreditNoteEmail("session", {
          isMainOnSession: isMain === true,
          isAdminOfSessionTenant: isAdmin === true,
          isTenantAdminOfNoteTenant: false,
        })
      ) {
        return respond({ sent: 0, reason: "not allowed" }, 403);
      }

      candidates = await findUnsentBySession(svc, lesson_session_id, tenantId);
    } else {
      const found = await findUnsentById(svc, credit_note_id);
      if (!found.ok) {
        console.log(`credit-note email ${found.reason}`);
        return respond({ sent: 0, reason: "lookup failed" });
      }
      if (found.sending) return respond({ sent: 0, reason: "sending" });
      if (!found.notes.length) return respond({ sent: 0, reason: "nothing to send" });
      tenantId = found.notes[0].tenant_id;

      const { data: isTenantAdmin } = await rpc.hasBillingEdit(anon, tenantId);
      if (
        !authorizeCreditNoteEmail("note", {
          isMainOnSession: false,
          isAdminOfSessionTenant: false,
          isTenantAdminOfNoteTenant: isTenantAdmin === true,
        })
      ) {
        return respond({ sent: 0, reason: "not allowed" }, 403);
      }
      candidates = found;
    }

    if (!candidates.ok) {
      console.log(`credit-note email ${candidates.reason}`);
      return respond({ sent: 0, reason: "discovery failed" });
    }
    const notes = candidates.notes;
    if (!notes.length) return respond({ sent: 0 });

    const suspended = await fetchTenantSuspended(svc, tenantId);
    if (suspended === null) {
      return respond({ sent: 0, reason: "tenant check failed" });
    }
    if (!canEmailForTenant({ suspended })) {
      return respond({ sent: 0, reason: "tenant suspended" });
    }

    const spentRes = await findSpentNoteIds(svc, notes.map((n) => n.id));
    if (!spentRes.ok) {
      console.log(`credit-note email ${spentRes.reason}`);
      return respond({ sent: 0, reason: "applications check failed" });
    }
    const itemsRes = await findEmailedInvoiceItemIds(
      svc,
      [...new Set(notes.map((n) => n.invoice_item_id).filter(Boolean))],
    );
    if (!itemsRes.ok) {
      console.log(`credit-note email ${itemsRes.reason}`);
      return respond({ sent: 0, reason: "sibling check failed" });
    }

    const balances = await fetchBalances(
      svc,
      tenantId,
      [...new Set(notes.map((n) => n.parent_id))],
    );

    const { sent, firstSkip } = await sendNotes(
      svc,
      notes,
      { spent: spentRes.spent, emailedItems: itemsRes.items },
      {
        send: resendSender(Deno.env.get("RESEND_API_KEY")),
        balances,
        manual: mode === "note",
      },
    );

    return respond(sent === 0 && firstSkip ? { sent, reason: firstSkip } : { sent });
  } catch (e) {
    console.log(`credit-note-emails error: ${(e as Error).message}`);
    return respond({ sent: 0, reason: "internal" });
  }
}));
