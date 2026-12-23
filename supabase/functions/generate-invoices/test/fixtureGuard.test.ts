
import {
  assert,
  assertEquals,
  assertRejects,
  assertStringIncludes,
} from "jsr:@std/assert@1";
import { generateInvoices } from "../core.ts";
import { emailCreatedInvoices, retryUnsentInvoiceEmails } from "../domain/emailDelivery.ts";
import {
  newScenario,
  monthEnded,
  getInvoice,
  checkInvariants,
  svc,
} from "./helpers.ts";


Deno.test("fixture guard: a scenario that expects NO lessons is refused at construction", async () => {
  await assertRejects(
    () =>
      newScenario({
        price: 30,
        billing: monthEnded("2026-01"),
        enrolledAt: "2026-03-01",
      }),
    Error,
    "vacuous fixture",
  );
});

Deno.test("fixture guard: no test closes an enrolment from the WALL CLOCK", async () => {
  const dir = new URL(".", import.meta.url);
  const offenders: string[] = [];
  for await (const entry of Deno.readDir(dir)) {
    if (!entry.isFile || !entry.name.endsWith(".ts")) continue;
    const text = await Deno.readTextFile(new URL(entry.name, dir));
    text.split("\n").forEach((line, i) => {
      if (/unenrolled_at:\s*new Date\(/.test(line)) offenders.push(`${entry.name}:${i + 1}`);
    });
  }
  assertEquals(offenders, [], "close enrolments with a pinned +08:00 literal, never the wall clock");
});

Deno.test("fixture guard: every read or delete of a closed month names ONE school", async () => {
  const dir = new URL(".", import.meta.url);
  const offenders: string[] = [];
  let seen = 0;
  for await (const entry of Deno.readDir(dir)) {
    if (!entry.isFile || !entry.name.endsWith(".ts")) continue;
    const text = await Deno.readTextFile(new URL(entry.name, dir));
    for (const m of text.matchAll(/\.from\s*\(\s*["'`]billing_periods["'`]\s*,?\s*\)(?:\s*\.\w+\((?:[^()]|\([^()]*\))*\))*/g)) {
      seen++;
      if (!/\.eq\s*\(\s*["'`]tenant_id["'`]|\.insert\s*\([^)]*\btenant_id:/.test(m[0])) offenders.push(`${entry.name}:${text.slice(0, m.index).split("\n").length}`);
    }
  }
  assert(seen > 10, `only ${seen} found: the search no longer matches how the tests are written`);
  assertEquals(offenders, [], "add .eq(\"tenant_id\", s.tenantId): other schools share this database");
});
