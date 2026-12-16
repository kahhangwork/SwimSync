export const MUTATIONS = [
  {
    "id": "1",
    "why": "service client passed to an authorise call",
    "file": "credit-note-emails/index.ts",
    "from": "rpc.hasBillingEdit(anon, tenantId)",
    "to": "rpc.hasBillingEdit(svc, tenantId)",
    "check": "credit-note-emails/index.ts"
  },
  {
    "id": "184",
    "why": "service client passed to packagesAdmin",
    "file": "package-emails/index.ts",
    "from": "packagesAdmin(anon, pkg.tenant_id as string)",
    "to": "packagesAdmin(svc, pkg.tenant_id as string)",
    "check": "package-emails/index.ts"
  },
  {
    "id": "2a",
    "why": "origin prefix-matched",
    "file": "_shared/cors.ts",
    "from": "if (PROD_ORIGINS.has(url.origin)) return url.origin;",
    "to": "if ([...PROD_ORIGINS].some((o) => origin.startsWith(o))) return origin;",
    "test": "../_shared/cors.test.ts",
    "filter": "gets NO Allow-Origin"
  },
  {
    "id": "2b",
    "why": "only :3000 loopback",
    "file": "_shared/cors.ts",
    "from": "url.protocol === \"http:\" && LOOPBACK_HOSTS.has(url.hostname)",
    "to": "url.origin === \"http://localhost:3000\"",
    "test": "../_shared/cors.test.ts",
    "filter": "is echoed"
  },
  {
    "id": "5",
    "why": "live student name joined",
    "file": "credit-note-emails/dao/noteSelect.ts",
    "from": "lesson_session_id, student_name,",
    "to": "lesson_session_id, students(full_name),",
    "test": "../credit-note-emails/test/core.test.ts",
    "filter": "RISK 6"
  },
  {
    "id": "6",
    "why": "live class title joined",
    "file": "credit-note-emails/dao/noteSelect.ts",
    "from": "invoice_items(class_title, session_date)",
    "to": "invoice_items(class_title, session_date), lesson_sessions(classes(title))",
    "test": "../credit-note-emails/test/core.test.ts",
    "filter": "RISK 6"
  },
  {
    "id": "7",
    "why": "note path widened to a session admin",
    "file": "credit-note-emails/domain/email.ts",
    "from": "return caller.isTenantAdminOfNoteTenant;",
    "to": "return caller.isTenantAdminOfNoteTenant || caller.isAdminOfSessionTenant;",
    "test": "../credit-note-emails/test/email.test.ts",
    "filter": "RISK 4: note path"
  },
  {
    "id": "8a",
    "why": "partly applied note sendable",
    "file": "credit-note-emails/domain/email.ts",
    "from": "if (note.hasApplications) return false;",
    "to": "",
    "test": "../credit-note-emails/test/email.test.ts",
    "filter": "PARTLY applied"
  },
  {
    "id": "8b",
    "why": "applied note sendable",
    "file": "credit-note-emails/domain/email.ts",
    "from": "if (note.status !== \"available\") return false;",
    "to": "",
    "test": "../credit-note-emails/test/email.test.ts",
    "filter": "applied status alone"
  },
  {
    "id": "9",
    "why": "suspended business emails",
    "file": "credit-note-emails/domain/email.ts",
    "from": "return !t.suspended;",
    "to": "return true;",
    "test": "../credit-note-emails/test/email.test.ts",
    "filter": "RISK 10"
  },
  {
    "id": "10",
    "why": "thrown fetch releases the claim",
    "file": "credit-note-emails/domain/email.ts",
    "from": "case \"server_error\":\n    case \"threw\":\n      return \"keep\";",
    "to": "case \"server_error\":\n      return \"keep\";\n    case \"threw\":\n      return \"release\";",
    "test": "../credit-note-emails/test/email.test.ts",
    "filter": "THROWN fetch"
  },
  {
    "id": "11",
    "why": "5xx typed as rejected",
    "file": "credit-note-emails/domain/email.ts",
    "from": "if (status >= 500) return \"server_error\";",
    "to": "",
    "test": "../credit-note-emails/test/email.test.ts",
    "filter": "a 5xx keeps the claim"
  },
  {
    "id": "12",
    "why": "reversed draws counted as spent",
    "file": "credit-note-emails/dao/creditNotes.repo.ts",
    "from": ".select(\"credit_note_id\")\n    .is(\"reversed_at\", null)",
    "to": ".select(\"credit_note_id\")",
    "test": "../credit-note-emails/test/core.test.ts",
    "filter": "Item 3"
  },
  {
    "id": "14",
    "why": "settle not conditional on the token",
    "file": "credit-note-emails/dao/creditNotes.repo.ts",
    "from": ".eq(\"id\", noteId)\n      .eq(\"email_claimed_at\", claimedAt)",
    "to": ".eq(\"id\", noteId)",
    "test": "../credit-note-emails/test/core.test.ts",
    "filter": "RE-ISSUED mid-send"
  },
  {
    "id": "16",
    "why": "no per-note isolation",
    "file": "credit-note-emails/domain/notes.ts",
    "edits": [
      [
        "result = { sent: false, outcome: \"threw\", reason: (e as Error).message };",
        "throw e;"
      ],
      [
        "console.log(`credit-note email threw (${note.id}): ${(e as Error).message}`);",
        "throw e;"
      ]
    ],
    "test": "../credit-note-emails/test/core.test.ts",
    "filter": "RISK 12"
  },
  {
    "id": "17",
    "why": "a throw settled as rejected",
    "file": "credit-note-emails/domain/notes.ts",
    "from": "result = { sent: false, outcome: \"threw\"",
    "to": "result = { sent: false, outcome: \"rejected\"",
    "test": "../credit-note-emails/test/core.test.ts",
    "filter": "RISK 8"
  },
  {
    "id": "20",
    "why": "unknown tenant read as live",
    "file": "credit-note-emails/domain/notes.ts",
    "from": "?? \"no row\"}`,\n    );\n    return null;",
    "to": "?? \"no row\"}`,\n    );\n    return false;",
    "test": "../credit-note-emails/test/core.test.ts",
    "filter": "FAILS CLOSED"
  },
  {
    "id": "21a",
    "why": "spent check not failed closed",
    "file": "credit-note-emails/index.ts",
    "from": "if (!spentRes.ok) {\n",
    "to": "if (false) {\n",
    "check": "credit-note-emails/index.ts"
  },
  {
    "id": "21b",
    "why": "sibling check not failed closed",
    "file": "credit-note-emails/index.ts",
    "from": "if (!itemsRes.ok) {\n",
    "to": "if (false) {\n",
    "check": "credit-note-emails/index.ts"
  },
  {
    "id": "22",
    "why": "coach path claims like a human",
    "file": "credit-note-emails/domain/notes.ts",
    "from": "deps.manual ?? false",
    "to": "deps.manual ?? true",
    "test": "../credit-note-emails/test/core.test.ts",
    "filter": "never auto-sent"
  },
  {
    "id": "25",
    "why": "total row dropped when equal",
    "file": "credit-note-emails/domain/email.ts",
    "edits": [
      [
        "Total credit with ${escapeHtml(d.businessName)}",
        "${d.creditBalance === d.amount ? \"\" : `Total credit with ${escapeHtml(d.businessName)}`}"
      ]
    ],
    "test": "../credit-note-emails/test/email.test.ts",
    "filter": "both lines render"
  },
  {
    "id": "26",
    "why": "formatDate builds a Date",
    "file": "credit-note-emails/domain/email.ts",
    "from": "return `${Number(m[3])} ${month} ${m[1]}`;",
    "to": "return `${new Date(dateStr + 'T00:00:00+08:00').getUTCDate()} ${month} ${m[1]}`;",
    "test": "../credit-note-emails/test/email.test.ts",
    "filter": "RISK 13"
  },
  {
    "id": "28",
    "why": "credit note: Geist without a fallback",
    "file": "credit-note-emails/domain/email.ts",
    "from": "font-family:Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;",
    "to": "font-family:Geist;",
    "test": "../credit-note-emails/test/email.test.ts",
    "filter": "every variant is email-safe"
  },
  {
    "id": "30",
    "why": "body's now wins",
    "file": "generate-invoices/clock.ts",
    "from": "return { ...opts, now: await dbNow(client, deps) };",
    "to": "return { now: await dbNow(client, deps), ...opts };",
    "test": "test/clock.test.ts",
    "filter": "withDbNow"
  },
  {
    "id": "31a",
    "why": "seal read across tenants",
    "file": "generate-invoices/dao/billing.repo.ts",
    "from": ".eq(\"billing_month\", billingMonth)\n      .eq(\"tenant_id\", tenantId)\n      .maybeSingle()",
    "to": ".eq(\"billing_month\", billingMonth)\n      .limit(1).maybeSingle()",
    "test": "test/isolation.test.ts",
    "filter": "does NOT seal it for another"
  },
  {
    "id": "31b",
    "why": "classes read across tenants",
    "file": "generate-invoices/dao/billing.repo.ts",
    "from": ".eq(\"tenant_id\", tenantId)   // ",
    "to": ".order(\"title\") // ",
    "test": "test/isolation.test.ts",
    "filter": "two tenants bill independently"
  },
  {
    "id": "34",
    "why": "inactive classes dropped from the scan",
    "file": "generate-invoices/dao/billing.repo.ts",
    "from": ".eq(\"tenant_id\", tenantId)   // ",
    "to": ".eq(\"tenant_id\", tenantId).eq(\"is_active\", true) // ",
    "test": "test/classDeactivation.test.ts",
    "filter": "still bills the lessons it taught"
  },
  {
    "id": "35",
    "why": "bills around a blocked class",
    "file": "generate-invoices/core.ts",
    "from": "if (blocking.length) {",
    "to": "if (false) {",
    "test": "test/completeness.test.ts",
    "filter": "blocks BOTH"
  },
  {
    "id": "36",
    "why": "engine sends its own due_date",
    "file": "generate-invoices/dao/billing.repo.ts",
    "from": "credit_applied: credit,",
    "to": "credit_applied: credit, due_date: \"2099-01-01\",",
    "test": "test/createdEmails.test.ts",
    "filter": "due date:"
  },
  {
    "id": "40a",
    "why": "stops on a short page",
    "file": "generate-invoices/dao/paging.ts",
    "from": "if (rows.length >= count) return out;",
    "to": "if (rows.length < pageSize) return out;",
    "test": "test/speed.test.ts",
    "filter": "server caps rows"
  },
  {
    "id": "40b",
    "why": "read error swallowed",
    "file": "generate-invoices/dao/paging.ts",
    "from": "if (error) throw new Error(`${what}: ${error.message}`);",
    "to": "if (error) return out;",
    "test": "test/speed.test.ts",
    "filter": "THROWS on an error"
  },
  {
    "id": "40c",
    "why": "no chunking",
    "file": "generate-invoices/dao/paging.ts",
    "from": "i += IN_CHUNK) {\n    const chunk = unique.slice(i, i + IN_CHUNK);",
    "to": "i += 100000) {\n    const chunk = unique.slice(i, i + 100000);",
    "test": "test/speed.test.ts",
    "filter": "is chunked"
  },
  {
    "id": "40d",
    "why": "keyset dropped",
    "file": "generate-invoices/dao/paging.ts",
    "from": "if (last !== null) q = q.gt(orderKey, last);",
    "to": "",
    "test": "test/speed.test.ts",
    "filter": "server caps rows"
  },
  {
    "id": "42",
    "why": "month from the UTC date",
    "file": "generate-invoices/dates.ts",
    "from": "const [y, m] = dateInTimeZone(now, timeZone).split",
    "to": "const [y, m] = now.toISOString().slice(0, 10).split",
    "test": "test/dates.test.ts",
    "filter": "previousBillingMonth"
  },
  {
    "id": "44a",
    "why": "null run day becomes day 1",
    "file": "generate-invoices/dates.ts",
    "from": "if (day < 1) return DEFAULT_INVOICE_RUN_DAY;",
    "to": "if (day < 1) return 1;",
    "test": "test/dates.test.ts",
    "filter": "clampRunDay"
  },
  {
    "id": "44b",
    "why": "29-31 kept",
    "file": "generate-invoices/dates.ts",
    "from": "return Math.min(28, day);",
    "to": "return day;",
    "test": "test/dates.test.ts",
    "filter": "clampRunDay"
  },
  {
    "id": "46",
    "why": "unreadable draws treated as none",
    "file": "generate-invoices/domain/drawn.ts",
    "from": "if (drawnErr || !drawnRows) {",
    "to": "if (drawnErr || !drawnRows) continue;\n    if (false) {",
    "test": "test/wave6.test.ts",
    "filter": "W6-6"
  },
  {
    "id": "47",
    "why": "5xx settled as sent",
    "file": "generate-invoices/domain/emailTemplates.ts",
    "from": "case \"key_reused\":\n      return \"sent\";",
    "to": "case \"key_reused\":\n    case \"server_error\" as never:\n      return \"sent\";",
    "test": "test/emailClaim.test.ts",
    "filter": "a 5xx KEEPS"
  },
  {
    "id": "48",
    "why": "sendInvoiceEmail throws",
    "file": "generate-invoices/domain/emailDelivery.ts",
    "from": "return { sent: false, outcome: \"threw\", reason: `fetch_error",
    "to": "throw e; return { sent: false, outcome: \"threw\", reason: `fetch_error",
    "test": "test/email.test.ts",
    "filter": "fetch throws"
  },
  {
    "id": "49",
    "why": "settle not conditional on the token",
    "file": "generate-invoices/dao/email.repo.ts",
    "from": ".eq(\"id\", invoiceId)\n      .eq(\"invoice_email_claimed_at\", claimedAt)",
    "to": ".eq(\"id\", invoiceId)",
    "test": "test/emailClaim.test.ts",
    "filter": "a stale settle"
  },
  {
    "id": "50",
    "why": "send without a claim",
    "file": "generate-invoices/domain/emailDelivery.ts",
    "from": "if (!claim) {",
    "to": "if (false) {",
    "test": "test/emailRetry.test.ts",
    "filter": "AT MOST once"
  },
  {
    "id": "54",
    "why": "first send without a claim",
    "file": "generate-invoices/domain/emailDelivery.ts",
    "from": "if (!claim) {",
    "to": "if (false) {",
    "test": "test/emailClaim.test.ts",
    "filter": "racing a concurrent run"
  },
  {
    "id": "51",
    "why": "concurrent workers double-send",
    "file": "generate-invoices/domain/emailDelivery.ts",
    "from": "if (!claim) {",
    "to": "if (false) {",
    "test": "test/speed.test.ts",
    "filter": "never double-send"
  },
  {
    "id": "55",
    "why": "a typo turns emails off",
    "file": "generate-invoices/domain/emailDelivery.ts",
    "from": "return raw?.trim().toLowerCase() !== \"off\";",
    "to": "return raw === undefined || raw === \"on\";",
    "test": "test/email.test.ts",
    "filter": "invoiceEmailsEnabled"
  },
  {
    "id": "56a",
    "why": "suspended tenant retried",
    "file": "generate-invoices/domain/emailDelivery.ts",
    "from": "if (status === \"tenant_suspended\") return false;",
    "to": "",
    "test": "test/email.test.ts",
    "filter": "suspended tenant never"
  },
  {
    "id": "56b",
    "why": "auto-disabled retried on auto",
    "file": "generate-invoices/domain/emailDelivery.ts",
    "from": "if (status === \"auto_disabled\" && !isManual) return false;",
    "to": "",
    "test": "test/email.test.ts",
    "filter": "auto-disabled skipped"
  },
  {
    "id": "57a",
    "why": "item-less invoice sent",
    "file": "generate-invoices/domain/emailDelivery.ts",
    "from": "if (!items.length) {\n",
    "to": "if (false) {\n",
    "test": "test/emailRetry.test.ts",
    "filter": "unreadable or missing line items"
  },
  {
    "id": "58a",
    "why": "excludeIds ignored",
    "file": "generate-invoices/domain/emailDelivery.ts",
    "from": "if (opts.excludeIds && opts.excludeIds.length) {",
    "to": "if (false) {",
    "test": "test/emailRetry.test.ts",
    "filter": "excludeIds holds"
  },
  {
    "id": "58c",
    "why": "MAY_HAVE_SENT retried automatically",
    "file": "generate-invoices/domain/emailDelivery.ts",
    "edits": [
      [
        "opts.manual ?? false",
        "true"
      ],
      [
        "let discover = repo.discoverUnsentInvoices(supabase, tenantId, billingMonth);",
        "let discover = supabase.from(\"invoices\").select(repo.INVOICE_EMAIL_SELECT).eq(\"tenant_id\", tenantId).eq(\"billing_month\", billingMonth) as any;"
      ]
    ],
    "test": "test/emailClaim.test.ts",
    "filter": "NEVER picked by the automatic"
  },
  {
    "id": "60",
    "why": "human resend not manual",
    "file": "generate-invoices/domain/emailDelivery.ts",
    "from": "{ ...opts, manual: true }",
    "to": "{ ...opts }",
    "test": "test/emailClaim.test.ts",
    "filter": "a human resend of MAY_HAVE_SENT"
  },
  {
    "id": "61a",
    "why": "suspended business resent",
    "file": "generate-invoices/domain/emailDelivery.ts",
    "from": "suspended_at !== null) {",
    "to": "suspended_at === undefined) {",
    "test": "test/emailClaim.test.ts",
    "filter": "SUSPENDED"
  },
  {
    "id": "62",
    "why": "blocked notice reaches other tenants",
    "file": "generate-invoices/domain/emailDelivery.ts",
    "from": "? await q.or(`tenant_id.eq.${opts.tenantId},role.eq.platform_admin`)",
    "to": "? await q.in(\"role\", [\"coach\", \"tenant_admin\", \"platform_admin\"])",
    "test": "test/emailRetry.test.ts",
    "filter": "blocked notice"
  },
  {
    "id": "64",
    "why": "covered invoice asks for payment",
    "file": "generate-invoices/domain/emailTemplates.ts",
    "from": "const fullyCovered = data.net === 0;",
    "to": "const fullyCovered = false;",
    "test": "test/email.test.ts",
    "filter": "fully-covered invoice carries no"
  },
  {
    "id": "65",
    "why": "a new key per attempt",
    "file": "generate-invoices/domain/emailTemplates.ts",
    "from": "return `invoice/${invoiceId}`;",
    "to": "return `invoice/${invoiceId}/${performance.now()}`;",
    "test": "test/emailClaim.test.ts",
    "filter": "reuses the SAME key"
  },
  {
    "id": "66",
    "why": "invoice: Geist without a fallback",
    "file": "generate-invoices/domain/emailTemplates.ts",
    "from": "\"Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif\"",
    "to": "\"Geist\"",
    "test": "test/email.test.ts",
    "filter": "every variant is email-safe"
  },
  {
    "id": "67",
    "why": "unreadable settings defaulted",
    "file": "generate-invoices/domain/guards.ts",
    "from": "if (mode === \"auto\" && (tenantErr || !tenantRow)) {",
    "to": "if (false) {",
    "test": "test/guards.test.ts",
    "filter": "unreadable business"
  },
  {
    "id": "68",
    "why": "ordering guard removed",
    "file": "generate-invoices/domain/guards.ts",
    "from": "if (blockingEarlier) {",
    "to": "if (false) {",
    "test": "test/orderingGuard.test.ts",
    "filter": "P1 arm"
  },
  {
    "id": "101",
    "why": "force bypasses the ordering guard",
    "file": "generate-invoices/domain/guards.ts",
    "from": "if (blockingEarlier) {",
    "to": "if (blockingEarlier && !force) {",
    "test": "test/orderingGuard.test.ts",
    "filter": "force: true does NOT"
  },
  {
    "id": "102",
    "why": "undecidable guard halts billing",
    "file": "generate-invoices/orderingGuard.ts",
    "from": "`predicate error, failing skippable — ${String(err)}`\n    );\n    return null;",
    "to": "`predicate error, failing skippable — ${String(err)}`\n    );\n    throw err;",
    "test": "test/orderingGuard.test.ts",
    "filter": "a guard that cannot decide"
  },
  {
    "id": "69a",
    "why": "run day binds a manual run",
    "file": "generate-invoices/domain/guards.ts",
    "from": "if (mode === \"auto\" && !force) {",
    "to": "if (!force) {",
    "test": "test/guards.test.ts",
    "filter": "MANUAL run before the day"
  },
  {
    "id": "69b",
    "why": "run-day guard removed",
    "file": "generate-invoices/domain/guards.ts",
    "from": "if (today < runDay) {",
    "to": "if (false) {",
    "test": "test/guards.test.ts",
    "filter": "before the configured day"
  },
  {
    "id": "70",
    "why": "UTC day of month",
    "file": "generate-invoices/domain/guards.ts",
    "from": "const today = dayOfMonthInTimeZone(now);",
    "to": "const today = now.getDate();",
    "test": "test/guards.test.ts",
    "filter": "SGT decides the day"
  },
  {
    "id": "71",
    "why": "seals after a failed write",
    "file": "generate-invoices/domain/seal.ts",
    "from": "unclaimedBillable === 0 &&\n    !invoiceWriteFailed;",
    "to": "unclaimedBillable === 0;",
    "test": "test/seal.test.ts",
    "filter": "seal: a failed"
  },
  {
    "id": "77",
    "why": "retired home class unpriced",
    "file": "generate-invoices/dao/billing.repo.ts",
    "from": ".eq(\"tenant_id\", tenantId)   // ",
    "to": ".eq(\"tenant_id\", tenantId).eq(\"is_active\", true) // ",
    "test": "test/makeups.test.ts",
    "filter": "home class DEACTIVATED"
  },
  {
    "id": "78",
    "why": "an unpriced trial bills 0",
    "file": "generate-invoices/domain/tally.ts",
    "from": "return trialRateFor(cat, sessionDate) ?? classPrice;",
    "to": "return trialRateFor(cat, sessionDate) ?? 0;",
    "test": "test/trials.test.ts",
    "filter": "NO trial rate set"
  },
  {
    "id": "79a",
    "why": "vacuous month seals",
    "file": "generate-invoices/domain/seal.ts",
    "from": "classesComplete > 0 &&\n    ",
    "to": "",
    "test": "test/seal.test.ts",
    "filter": "NOTHING DUE"
  },
  {
    "id": "79b",
    "why": "unclaimed lessons sealed over",
    "file": "generate-invoices/domain/seal.ts",
    "from": "unclaimedBillable === 0 &&\n",
    "to": "",
    "test": "test/unclaimed.test.ts",
    "filter": "holds the month OPEN"
  },
  {
    "id": "80",
    "why": "deferred parents not counted",
    "file": "generate-invoices/domain/tally.ts",
    "from": "for (const pid of deferrableParentIds) deferredParents.add(pid);",
    "to": "",
    "test": "test/multiClass.test.ts",
    "filter": "deferral is reported"
  },
  {
    "id": "82",
    "why": "bookings left out of who is expected",
    "file": "generate-invoices/domain/tally.ts",
    "from": ": expectedStudentsOn(date, enrolmentSpans, bookingsByDate);",
    "to": ": studentsEnrolledOn(date, enrolmentSpans);",
    "test": "test/trials.test.ts",
    "filter": "is expected on ITS date"
  },
  {
    "id": "83",
    "why": "vacuous month seals",
    "file": "generate-invoices/domain/seal.ts",
    "from": "classesComplete > 0 &&\n    ",
    "to": "",
    "test": "test/closedSpans.test.ts",
    "filter": "T4: a span closed"
  },
  {
    "id": "85",
    "why": "gate uses today's enrolment for every date",
    "file": "generate-invoices/domain/tally.ts",
    "from": ": expectedStudentsOn(date, enrolmentSpans, bookingsByDate);",
    "to": ": expectedStudentsOn(date, enrolmentSpans.filter((e) => !e.until).map((e) => ({ ...e, from: \"2000-01-01\" })), bookingsByDate);",
    "test": "test/enrolmentSpans.test.ts",
    "filter": "joins mid-month"
  },
  {
    "id": "86a",
    "why": "retired class still expected",
    "file": "generate-invoices/domain/tally.ts",
    "from": "const lastScheduledDate: string | null = cls.is_active",
    "to": "const lastScheduledDate: string | null = true",
    "test": "test/classDeactivation.test.ts",
    "filter": "after deactivation is not expected"
  },
  {
    "id": "86b",
    "why": "retired class never expected",
    "file": "generate-invoices/domain/tally.ts",
    "from": "? dateInTimeZone(new Date(String(cls.deactivated_at)), APP_TIMEZONE)",
    "to": "? null",
    "test": "test/classDeactivation.test.ts",
    "filter": "unmarked BEFORE deactivation"
  },
  {
    "id": "87a",
    "why": "no booked-guest term",
    "file": "generate-invoices/domain/tally.ts",
    "from": "if (\n      !billableStudentIds.length &&\n      !bookingsByDate.size &&",
    "to": "if (\n      !billableStudentIds.length &&",
    "test": "test/guestOnlyClass.test.ts",
    "filter": "u"
  },
  {
    "id": "87b",
    "why": "no closed-span term",
    "file": "generate-invoices/domain/tally.ts",
    "from": "&&\n      !expectedDates.some((d) => studentsEnrolledOn(d, enrolmentSpans).length > 0)",
    "to": "",
    "test": "test/closedSpans.test.ts",
    "filter": "T1b"
  },
  {
    "id": "87c",
    "why": "term counts enrolments",
    "file": "generate-invoices/domain/tally.ts",
    "from": "!expectedDates.some((d) => studentsEnrolledOn(d, enrolmentSpans).length > 0)",
    "to": "!enrolmentSpans.length",
    "test": "test/closedSpans.test.ts",
    "filter": "T4: a span closed"
  },
  {
    "id": "100a",
    "why": "ordering guard: no closed-span term",
    "file": "generate-invoices/orderingGuard.ts",
    "from": "&&\n      !expectedDates.some((d) => studentsEnrolledOn(d, enrolmentSpans).length > 0)",
    "to": "",
    "test": "test/closedSpans.test.ts",
    "filter": "T5"
  },
  {
    "id": "88",
    "why": "force overrides unmarked attendance",
    "file": "generate-invoices/core.ts",
    "from": "if (blocking.length) {",
    "to": "if (blocking.length && !force) {",
    "test": "test/seal.test.ts",
    "filter": "forced run on an INCOMPLETE"
  },
  {
    "id": "89",
    "why": "present trial priced as a trial",
    "file": "generate-invoices/domain/tally.ts",
    "from": "if (status === \"trial_paid\") {",
    "to": "if (bookedCategory.has(`${studentId}:${sessionDate}`)) {",
    "test": "test/trials.test.ts",
    "filter": "marked PRESENT"
  },
  {
    "id": "84",
    "why": "trial category read from the class",
    "file": "generate-invoices/domain/tally.ts",
    "from": "bookedCategory.set(`${b.student_id}:${d}`, b.category_id as string);",
    "to": "bookedCategory.set(`${b.student_id}:${d}`, (cls as any).category_id as string);",
    "test": "test/trials.test.ts",
    "filter": "re-tagging the CLASS"
  },
  {
    "id": "90",
    "why": "priced by the month end",
    "file": "generate-invoices/domain/tally.ts",
    "from": "const classPrice = rateOn(classRates ?? [], c.id, sessionDate, c.title).price;",
    "to": "const classPrice = rateOn(classRates ?? [], c.id, \"2999-12-31\", c.title).price;",
    "test": "test/rates.test.ts",
    "filter": "repricing a class"
  },
  {
    "id": "91",
    "why": "unclaimed rows reach a claimed family's count",
    "file": "generate-invoices/domain/tally.ts",
    "from": "if (claimedStudentIds.has(a.student_id)) continue;",
    "to": "",
    "test": "test/unclaimed.test.ts",
    "filter": "TRIPWIRE"
  },
  {
    "id": "99",
    "why": "months below the floor block",
    "file": "generate-invoices/orderingGuard.ts",
    "from": "if (date < floor) continue;",
    "to": "",
    "test": "test/orderingGuard.test.ts",
    "filter": "below-floor"
  },
  {
    "id": "104",
    "why": "latest rate wins whatever the date",
    "file": "generate-invoices/rates.ts",
    "from": "if (r.effective_from > date) continue;",
    "to": "",
    "test": "test/rates.test.ts",
    "filter": "mid-month change"
  },
  {
    "id": "105",
    "why": "missing rate bills 0",
    "file": "generate-invoices/rates.ts",
    "from": "if (!best) {\n",
    "to": "if (!best) return { price: 0, paidCoachId: \"\" };\n  if (!best) {\n",
    "test": "test/rates.test.ts",
    "filter": "no rate in force"
  },
  {
    "id": "106a",
    "why": "non-attempts logged",
    "file": "generate-invoices/runLog.ts",
    "from": "&& !NON_ATTEMPT_STATUSES.has(r.status)",
    "to": "",
    "test": "test/runLog.test.ts",
    "filter": "RISK 3"
  },
  {
    "id": "106b",
    "why": "log write throws",
    "file": "generate-invoices/runLog.ts",
    "edits": [
      [
        "console.error(\"[runLog] billing_runs insert failed:\", error.message);\n      return { recorded: 0 };",
        "throw error;"
      ],
      [
        "console.error(\"[runLog] billing_runs insert threw:\", (e as Error).message);",
        "throw e;"
      ]
    ],
    "test": "test/runLog.test.ts",
    "filter": "never throws"
  },
  {
    "id": "107",
    "why": "stack stored",
    "file": "generate-invoices/runLog.ts",
    "from": "const msg = e instanceof Error ? e.message : String(e);",
    "to": "const msg = e instanceof Error ? (e.stack ?? \"\") : String(e);",
    "test": "test/runLog.test.ts",
    "filter": "RISK 11"
  },
  {
    "id": "121",
    "why": "re-run surfaces an existing invoice",
    "file": "generate-invoices/domain/invoices.ts",
    "from": "if (alreadyInvoiced.has(parentId)) {",
    "to": "if (alreadyInvoiced.has(parentId)) created.push({ items: [] } as never);\n    if (alreadyInvoiced.has(parentId)) {",
    "test": "test/createdEmails.test.ts",
    "filter": "result.created surfaces"
  },
  {
    "id": "165",
    "why": "unmeasured duration stored",
    "file": "generate-invoices/runLog.ts",
    "from": "&& ms >= 0 ? Math.round(ms) : null",
    "to": "? Math.round(ms) : null",
    "test": "test/runLog.test.ts",
    "filter": "duration_ms"
  },
  {
    "id": "179",
    "why": "requested_by trusted unparsed",
    "file": "generate-invoices/runLog.ts",
    "from": "typeof id === \"string\" && UUID_RE.test(id) ? id : null",
    "to": "(id as string) ?? null",
    "test": "test/runLog.test.ts",
    "filter": "malformed requested_by"
  },
  {
    "id": "182",
    "why": "name not snapshotted",
    "file": "generate-invoices/domain/tally.ts",
    "from": "student_name: studentNameById.get(ps.student_id) ?? null,",
    "to": "student_name: null,",
    "test": "test/rates.test.ts",
    "filter": "snapshots the student name"
  },
  {
    "id": "183",
    "why": "select string joined with +",
    "file": "package-emails/dao/packageEmails.repo.ts",
    "from": "\"id, status, name, lesson_count, ",
    "to": "\"id, status, name, \" + \"lesson_count, ",
    "check": "package-emails/index.ts"
  },
  {
    "id": "186a",
    "why": "array embed not normalised",
    "file": "package-emails/domain/packageEmailMapping.ts",
    "from": "const parent = Array.isArray(pkg.parents) ? pkg.parents[0] : pkg.parents;",
    "to": "const parent = pkg.parents as any;",
    "test": "../package-emails/test/packageEmailMapping.test.ts",
    "filter": "a"
  },
  {
    "id": "186b",
    "why": "hidden embed crashes",
    "file": "package-emails/domain/packageEmailMapping.ts",
    "from": "to: parentProfile?.email as",
    "to": "to: parentProfile!.email as",
    "test": "../package-emails/test/packageEmailMapping.test.ts",
    "filter": "a"
  },
  {
    "id": "190",
    "why": "package: Geist without a fallback",
    "file": "package-emails/domain/email.ts",
    "from": "Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif",
    "to": "Geist",
    "test": "../package-emails/test/email.test.ts",
    "filter": "email-safe"
  },
  {
    "id": "191",
    "why": "overdue recomputed on a UTC clock",
    "file": "public-invoice/core.ts",
    "from": "is_overdue: row.is_overdue === true,",
    "to": "is_overdue: row.due_date < new Date().toISOString().slice(0, 10),",
    "test": "../public-invoice/core.test.ts",
    "filter": "is_overdue is strictly"
  },
  {
    "id": "192",
    "why": "paid invoice claimable",
    "file": "public-invoice/core.ts",
    "from": "if (data.status !== \"outstanding\") return null;",
    "to": "",
    "test": "../public-invoice/core.test.ts",
    "filter": "a paid invoice is null"
  },
  {
    "id": "195a",
    "why": "public package leaks a key",
    "file": "public-package/core.ts",
    "from": "reference: row.reference_number,",
    "to": "reference: row.reference_number, parent: \"x\",",
    "test": "../public-package/core.test.ts",
    "filter": "key set is EXACT"
  },
  {
    "id": "195b",
    "why": "stale offer claimable",
    "file": "public-package/core.ts",
    "from": "if (row.status !== \"pending\") return null;",
    "to": "",
    "test": "../public-package/core.test.ts",
    "filter": "RISK 5"
  },
  {
    "id": "195c",
    "why": "suspended business sells",
    "file": "public-package/core.ts",
    "from": "if ((tenantRaw as { suspended_at?: string | null })?.suspended_at) return null;\n\n  return serialize",
    "to": "return serialize",
    "test": "../public-package/core.test.ts",
    "filter": "RISK 9"
  },
  {
    "id": "196",
    "why": "carried-over anchored on bring-in day",
    "file": "public-package/core.ts",
    "from": "const anchor = row.carried_over_start ?? row.start_date;",
    "to": "const anchor = row.start_date;",
    "test": "../public-package/core.test.ts",
    "filter": "ORIGINAL start"
  },
  {
    "id": "199",
    "why": "a second import path for email",
    "file": "generate-invoices/index.ts",
    "from": "from \"./domain/emailDelivery.ts\";",
    "to": "from \"./email.ts\";",
    "test": "../tierBoundaries.test.ts",
    "filter": "fence 4"
  },
  {
    "id": "75",
    "why": "a failed items write carries on",
    "file": "generate-invoices/domain/invoices.ts",
    "edits": [
      [
        "error: `invoice_items insert failed: ${itemsErr.message}`,\n      });\n      continue;",
        "error: `invoice_items insert failed: ${itemsErr.message}`,\n      });"
      ]
    ],
    "test": "test/seal.test.ts",
    "filter": "a failed invoice_items"
  }
];
