import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DRIVERS = join(dirname(fileURLToPath(import.meta.url)), "../../.claude/skills/run-ui-playwright/drivers");
export const MAX_PICK = 15;
export const MACHINES = 5;

export function allDrivers(dir = DRIVERS) {
  return readdirSync(dir).map((f) => f.match(/^verify-(.+)\.mjs$/)?.[1]).filter(Boolean).sort();
}

export function pick(raw, all = allDrivers()) {
  const names = [...new Set(String(raw ?? "").split(/[\s,]+/).filter(Boolean))].sort();
  if (!names.length) throw new Error("no browser test was named");
  const unknown = names.filter((n) => !all.includes(n));
  if (unknown.length) throw new Error(`no such browser test: ${unknown.join(", ")}`);
  if (names.length > MAX_PICK) throw new Error(`${names.length} tests chosen, and ${MAX_PICK} is the most in one run`);
  return names;
}

export function partsFor(count) {
  return Array.from({ length: Math.min(count, MACHINES) }, (_, i) => i + 1);
}

function main([flag, ...rest]) {
  const parts = flag === "--parts";
  const raw = parts ? rest.join(" ") : [flag, ...rest].join(" ");
  try {
    const count = parts && raw === "" ? allDrivers().length : pick(raw).length;
    console.log(parts ? `parts=${JSON.stringify(partsFor(count))}` : pick(raw).join(","));
    return 0;
  } catch (e) {
    console.error(`✗ ${e.message}`);
    return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
