import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { emailCreatedInvoices, notifyGenerationBlocked } from "../domain/emailDelivery.ts";
import type { CreatedInvoice } from "../types.ts";
import { fakeDb } from "./fakeDb.ts";

type Sent = { to: string; subject: string; html: string };

async function capturingEmails(run: () => Promise<unknown>): Promise<Sent[]> {
  const original = globalThis.fetch;
  const sent: Sent[] = [];
  globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
    if (String(url) !== "https://api.resend.com/emails") throw new Error(`unexpected request to ${url}`);
    sent.push(JSON.parse(init?.body as string));
    return Promise.resolve(Response.json({ id: "email-1" }));
  }) as typeof fetch;
  try {
    await run();
  } finally {
    globalThis.fetch = original;
  }
  return sent;
}

const profile = (id: string, role: string, tenant_id: string | null, admin_role_id: string | null = null) =>
  ({ id, email: `${id}@x.test`, role, tenant_id, admin_role_id });

const STAFF = {
  app_settings: [{ key: "invoice_block_notified", value: {} }],
  profiles: [
    profile("coach-a", "coach", "tenant-a"),
    profile("owner-a", "tenant_admin", "tenant-a"),
    profile("ops-a", "tenant_admin", "tenant-a", "role-ops-edit"),
    profile("ops-view-a", "tenant_admin", "tenant-a", "role-ops-view"),
    profile("money-a", "tenant_admin", "tenant-a", "role-billing"),
    profile("parent-a", "parent", "tenant-a"),
    profile("owner-b", "tenant_admin", "tenant-b"),
    profile("coach-b", "coach", "tenant-b"),
    profile("platform", "platform_admin", null),
  ],
  tenants: [
    { id: "tenant-a", owner_profile_id: "owner-a" },
    { id: "tenant-b", owner_profile_id: "owner-b" },
  ],
  tenant_role_permissions: [
    { role_id: "role-ops-edit", area: "operations", level: "edit" },
    { role_id: "role-ops-view", area: "operations", level: "view" },
    { role_id: "role-billing", area: "billing", level: "edit" },
  ],
};
const BLOCKING = [{ class_title: "Sat Beginners", session_date: "2026-12-05", unmarked_student_count: 2 }];

Deno.test("blocked notice: reaches the school's coach, owner and Operations-edit admin, and nobody else there", async () => {
  const { db, tables } = fakeDb(STAFF);
  const sent = await capturingEmails(() =>
    notifyGenerationBlocked(db, "2026-12", BLOCKING, { apiKey: "re_test", tenantId: "tenant-a" })
  );
  assertEquals(
    sent.map((e) => e.to).sort(),
    ["coach-a@x.test", "ops-a@x.test", "owner-a@x.test", "platform@x.test"],
  );
  assertStringIncludes(sent[0].subject, "December 2026");
  assertEquals(tables.app_settings[0].value, { "tenant-a:2026-12": "Sat Beginners|2026-12-05|2" });
  const again = await capturingEmails(() =>
    notifyGenerationBlocked(db, "2026-12", BLOCKING, { apiKey: "re_test", tenantId: "tenant-a" })
  );
  assertEquals(again, [], "the same unmarked lessons are not announced twice");
});

const invoice = (school: string): CreatedInvoice => ({
  invoice_id: `invoice-${school}`,
  parent_id: `parent-${school}`,
  tenant_id: `tenant-${school}`,
  billing_month: "2026-12",
  gross: 30,
  package: 0,
  credit: 0, referral: 0,
  balance_adjustment: 0,
  net: 30,
  due_date: "2027-01-15",
  items: [{
    student_id: `child-${school}`, student_name: null, session_date: "2026-12-05",
    class_title: "Sat Beginners", amount: 30, missed: false,
  }],
});

Deno.test("invoice email: each family gets its own name, child, school and logo", async () => {
  const claims: Record<string, string> = {
    "invoice-a": "2027-01-01T02:00:00Z",
    "invoice-b": "2027-01-01T02:00:01Z",
  };
  const unclaimed = new Set(Object.keys(claims));
  const claimed = (id: string) => ({ id, invoice_email_claimed_at: claims[id], invoice_email_sent_at: null });
  const { db, tables } = fakeDb(
    {
      invoices: [claimed("invoice-a"), claimed("invoice-b")],
      parents: [
        { id: "parent-a", profiles: { email: "a@x.test", full_name: "Mrs Tan" } },
        { id: "parent-b", profiles: { email: "b@x.test", full_name: "Mr Lim" } },
      ],
      tenants: [
        { id: "tenant-a", display_name: "Coastal Swim", logo_url: "https://x.test/coastal.png" },
        { id: "tenant-b", display_name: "Rivervale Swim", logo_url: null },
      ],
      students: [
        { id: "child-a", full_name: "Wei Ling" },
        { id: "child-b", full_name: "Marcus" },
      ],
    },
    {
      claim_invoice_email: ({ p_invoice_id }) => {
        const id = String(p_invoice_id);
        return unclaimed.delete(id) ? [{ claimed_at: claims[id], prior_state: "UNSENT" }] : [];
      },
    },
  );
  const sent = await capturingEmails(() =>
    emailCreatedInvoices(db, [invoice("a"), invoice("b")], { apiKey: "re_test", maxPerSecond: 1000 })
  );
  const seen = sent.map((e) => [
    e.to,
    ["Mrs Tan", "Mr Lim", "Wei Ling", "Marcus", "Coastal Swim", "Rivervale Swim", "https://x.test/coastal.png"]
      .filter((text) => e.html.includes(text)),
  ]);
  assertEquals(seen.sort(), [
    ["a@x.test", ["Mrs Tan", "Wei Ling", "Coastal Swim", "https://x.test/coastal.png"]],
    ["b@x.test", ["Mr Lim", "Marcus", "Rivervale Swim"]],
  ]);
  assertEquals(tables.invoices.map((i) => [i.invoice_email_sent_at !== null, i.invoice_email_claimed_at]), [
    [true, null],
    [true, null],
  ]);
});
