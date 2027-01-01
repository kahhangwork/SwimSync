
import { createClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../_shared/database.overrides.ts";
import { appUrlFrom } from "../_shared/appUrl.ts";
import { generateInvoices } from "./core.ts";
import type { GenerateOptions } from "./types.ts";
import { recordRuns, toErrorRows, toRunRows } from "./runLog.ts";
import { withDbNow } from "./clock.ts";
import {
  emailCreatedInvoices,
  invoiceEmailsEnabled,
  notifyGenerationBlocked,
  resendInvoiceEmail,
  retryUnsentInvoiceEmails,
  shouldRetryTenantEmails,
} from "./domain/emailDelivery.ts";

function logTimings(
  result: { billing_month: string; tenant_id?: string; invoices_created?: number; timings_ms?: unknown; per_tenant?: unknown[] },
  timings: Record<string, number>
) {
  console.log(
    `[generate-invoices] timings ${JSON.stringify({
      billing_month: result.billing_month,
      tenant_id: result.tenant_id ?? null,
      invoices_created: result.invoices_created ?? 0,
      run_ms: timings,
      engine_ms: result.per_tenant ? undefined : result.timings_ms,
    })}`
  );
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
    status,
  });
}

Deno.serve(async (req: Request) => {
  const auth = req.headers.get("Authorization") ?? "";
  if (auth !== `Bearer ${Deno.env.get("CRON_SECRET")}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const supabase = createClient<Database>(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  let opts: GenerateOptions = {};
  try {
    opts = await req.json();
  } catch {
  }

  const resendId = (opts as { resend_invoice_email?: unknown }).resend_invoice_email;
  if (resendId !== undefined) {
    if (typeof resendId !== "string" || !/^[0-9a-f-]{36}$/i.test(resendId)) {
      return json({ sent: false, reason: "bad request" }, 400);
    }
    return json(
      await resendInvoiceEmail(supabase, resendId, {
        apiKey: Deno.env.get("RESEND_API_KEY"),
        appUrl: appUrlFrom(Deno.env.get("APP_URL")),
      })
    );
  }

  const t0 = performance.now();
  const ms = (from: number) => Math.round(performance.now() - from);
  const emailMaxPerSecond = Number(Deno.env.get("RESEND_MAX_PER_SECOND")) || undefined;

  let blockedAlerts = 0;
  let runRecorded = false;
  try {
    opts = await withDbNow(opts, supabase, { supabaseUrl: Deno.env.get("SUPABASE_URL") });
    const result = await generateInvoices(supabase, opts);
    const generateMs = ms(t0);

    await recordRuns(supabase, toRunRows(result, opts, generateMs));
    runRecorded = true;

    const blockedRuns = (result.per_tenant ?? [result]).filter(
      (r) => r.status === "incomplete_attendance"
    );

    if (blockedRuns.length) {
      let alerts = 0;
      for (const r of blockedRuns) {
        const { notified } = await notifyGenerationBlocked(
          supabase,
          r.billing_month,
          (r.blocking ?? []).map((b) => ({
            class_title: b.class_title,
            session_date: b.session_date,
            unmarked_student_count: b.unmarked_student_count,
          })),
          { apiKey: Deno.env.get("RESEND_API_KEY"), tenantId: r.tenant_id }
        );
        alerts += notified;
      }

      if (!result.per_tenant) {
        const timings = { generate: generateMs, emails: 0, retry: 0, total: ms(t0) };
        logTimings(result, timings);
        return json({ ...result, emails_sent: 0, blocked_alerts_sent: alerts, run_timings_ms: timings });
      }
      blockedAlerts = alerts;
    }

    if (!invoiceEmailsEnabled(Deno.env.get("INVOICE_EMAILS"))) {
      console.log("[generate-invoices] invoice emails OFF (INVOICE_EMAILS=off) — none sent or retried");
      const timings = { generate: generateMs, emails: 0, retry: 0, total: ms(t0) };
      logTimings(result, timings);
      return json({
        ...result,
        emails_sent: 0,
        emails_retried: 0,
        invoice_emails: "off",
        blocked_alerts_sent: blockedAlerts,
        run_timings_ms: timings,
      });
    }

    const emailEnv = {
      apiKey: Deno.env.get("RESEND_API_KEY"),
      appUrl: appUrlFrom(Deno.env.get("APP_URL")),
      maxPerSecond: emailMaxPerSecond,
    };
    const tEmails = performance.now();
    const { emailsSent } = await emailCreatedInvoices(
      supabase,
      result.created ?? [],
      emailEnv
    );

    const emailsMs = ms(tEmails);
    const tRetry = performance.now();
    const isManual = opts.mode === "manual";
    let emailsRetried = 0;
    for (const run of result.per_tenant ?? [result]) {
      if (!run.tenant_id) continue;
      if (!shouldRetryTenantEmails(run.status, isManual)) continue;
      const excludeIds = (run.created ?? []).map((c) => c.invoice_id);
      const { emailsRetried: n } = await retryUnsentInvoiceEmails(
        supabase,
        run.tenant_id,
        run.billing_month,
        { ...emailEnv, excludeIds }
      );
      emailsRetried += n;
    }

    const timings = { generate: generateMs, emails: emailsMs, retry: ms(tRetry), total: ms(t0) };
    logTimings(result, timings);
    return json({
      ...result,
      emails_sent: emailsSent,
      emails_retried: emailsRetried,
      blocked_alerts_sent: blockedAlerts,
      run_timings_ms: timings,
    });
  } catch (e) {
    if (!runRecorded) await recordRuns(supabase, toErrorRows(opts, e, ms(t0)));
    return json({ error: (e as Error).message }, 500);
  }
});
