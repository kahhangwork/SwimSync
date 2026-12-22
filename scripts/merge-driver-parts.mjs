#!/usr/bin/env node
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DRIVERS = join(dirname(fileURLToPath(import.meta.url)), "../.claude/skills/run-ui-playwright/drivers");
const USAGE = "usage: merge-driver-parts.mjs <parts-dir> <out-dir> [--only <driver>]";
const ROW = /^\| ([a-z0-9-]+) \| (.+?) \| (.*?) \| (\d+) \|$/;

export function allDrivers(dir = DRIVERS) {
  return readdirSync(dir).map((f) => f.match(/^verify-(.+)\.mjs$/)?.[1]).filter(Boolean).sort();
}

export function mergeParts({ partsDir, outDir, expected }) {
  mkdirSync(outDir, { recursive: true });
  const parts = existsSync(partsDir)
    ? readdirSync(partsDir).filter((d) => statSync(join(partsDir, d)).isDirectory()).sort()
    : [];
  const rows = [];
  const clocks = new Set();
  const notes = [];
  const problems = [];
  for (const part of parts) {
    const from = join(partsDir, part);
    for (const f of readdirSync(from).sort()) {
      if (f === "summary.md") continue;
      if (f === "functions.log" || f === "selftest-lib.log") {
        appendFileSync(join(outDir, f), `===== ${part} =====\n${readFileSync(join(from, f), "utf8")}\n`);
      } else {
        const free = !existsSync(join(outDir, f));
        cpSync(join(from, f), join(outDir, free ? f : `${part}-${f}`), { recursive: true });
      }
    }
    const summary = join(from, "summary.md");
    if (!existsSync(summary)) {
      problems.push(`${part} left no summary: it stopped before its first driver. Read that job's log.`);
      continue;
    }
    for (const line of readFileSync(summary, "utf8").split("\n")) {
      const m = line.match(ROW);
      if (m) rows.push({ name: m[1], result: m[2], line });
      else if (line === "Real clock" || line.startsWith("Pinned at: ")) clocks.add(line);
      else if (line.trim() && !/^\| driver \||^\|---/.test(line)) notes.push(line);
    }
  }
  if (!expected.length) problems.push("No driver was expected, so this run proves nothing.");
  if (clocks.size > 1) problems.push(`The parts ran on different clocks: ${[...clocks].join(", ")}.`);
  const count = new Map();
  for (const r of rows) count.set(r.name, (count.get(r.name) ?? 0) + 1);
  for (const [name, n] of count) {
    if (n > 1) problems.push(`${name} was reported ${n} times.`);
    if (!expected.includes(name)) problems.push(`${name} was reported but not expected.`);
  }
  const missing = expected.filter((d) => !count.has(d));
  for (const name of missing) rows.push({ name, result: "NOT RUN", line: `| ${name} | NOT RUN | — | 0 |` });
  if (missing.length) problems.push(`${missing.length} of ${expected.length} driver(s) never ran.`);
  const failed = rows.filter((r) => r.result !== "PASS").map((r) => r.name);
  rows.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const out = [[...clocks].join(" / ") || "Clock unknown", ""];
  if (problems.length) out.push(...problems.map((p) => `✗ ${p}`), "");
  out.push("| driver | result | score | secs |", "|---|---|---|---|", ...rows.map((r) => r.line));
  if (notes.length) out.push("", ...notes);
  writeFileSync(join(outDir, "summary.md"), `${out.join("\n")}\n`);
  return { ok: !problems.length && !failed.length, problems, failed, missing, ran: rows.length - missing.length };
}

function main(argv) {
  const [partsDir, outDir, flag, only] = argv;
  if (!partsDir || !outDir || (flag && (flag !== "--only" || !only)) || argv.length > 4) return console.error(USAGE), 2;
  const got = mergeParts({ partsDir, outDir, expected: only ? [only] : allDrivers() });
  for (const p of got.problems) console.log(`::error::${p}`);
  if (got.failed.length) console.log(`✗ not passed: ${got.failed.join(", ")}`);
  console.log(`${got.ok ? "✓" : "✗"} ${got.ran} driver(s) reported, ${got.failed.length} not passed`);
  return got.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
