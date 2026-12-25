import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PRIVACY_VERSION } from "@/features/privacy/constants";

const DIR = join(__dirname, "..", "..", "supabase", "migrations");
const VERSION = /FUNCTION private\.privacy_version\(\)[\s\S]*?DATE '(\d{4}-\d{2}-\d{2})'/;

it("the date on the policy page is the version the database records", () => {
  const found = readdirSync(DIR).sort().flatMap((f) => VERSION.exec(readFileSync(join(DIR, f), "utf8"))?.[1] ?? []);
  expect(found.length).toBeGreaterThan(0);
  expect(PRIVACY_VERSION).toBe(found.at(-1));
});
