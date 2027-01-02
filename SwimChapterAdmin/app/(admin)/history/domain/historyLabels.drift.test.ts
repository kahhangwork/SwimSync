import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { ENTITY_LABELS } from "../constants";
import { ACTION_LABEL } from "./historyRows";

const MIGRATIONS = join(__dirname, "../../../../../supabase/migrations");

function newestBody(name: string): string {
  const start = new RegExp(`FUNCTION\\s+${name.replace(".", "\\.")}\\s*\\(`, "i");
  const bodies = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .flatMap((f) => {
      const sql = readFileSync(join(MIGRATIONS, f), "utf8");
      return sql.split(/CREATE (?:OR REPLACE )?(?=FUNCTION)/i).filter((part) => start.test(part.slice(0, 200)));
    });
  return bodies.at(-1) ?? "";
}

const pairs = (sql: string) =>
  Object.fromEntries([...sql.matchAll(/WHEN '([^']+)' THEN '([^']+)'/g)].map(([, stored, shown]) => [stored, shown]));

it("the database names each kind of thing as the screen does, so search and filters match", () => {
  const named = pairs(newestBody("admin_tables.entity_label"));
  expect(Object.keys(named).length).toBeGreaterThan(0);
  expect(named).toEqual({ ...ENTITY_LABELS });
});

it("the database names each event as the screen does", () => {
  const events = /CASE action([\s\S]*?)END AS event/.exec(newestBody("public.history_table"))?.[1] ?? "";
  expect(Object.keys(pairs(events)).length).toBeGreaterThan(0);
  expect(pairs(events)).toEqual(Object.fromEntries(ACTION_LABEL));
});
