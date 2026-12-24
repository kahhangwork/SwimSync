
import { assertEquals } from "jsr:@std/assert@1";

const ROOT = new URL(".", import.meta.url).pathname.replace(/\/$/, "");
const SCOPE = ["generate-invoices", "package-emails", "credit-note-emails", "public-invoice", "public-package"];
const FACADES: Record<string, string[]> = {
  "generate-invoices": ["./core.ts", "./runLog.ts", "./clock.ts"],
  "package-emails": [],
  "credit-note-emails": [],
  "public-invoice": ["./core.ts"],
  "public-package": ["./core.ts"],
};

type Entry = { file: string; snippet: string; count: number; why: string };

const ALLOWED_DATA_ACCESS: Entry[] = [
  { file: "generate-invoices/clock.ts", snippet: "let res = await client.rpc(\"app_now\");", count: 1, why: "STAYS — clock.ts is not moved (plan §5); dbNow takes its client as an argument" },
  { file: "generate-invoices/clock.ts", snippet: "res = await client.rpc(\"app_now\");", count: 1, why: "STAYS — clock.ts is not moved (plan §5); dbNow takes its client as an argument" },
  { file: "public-invoice/core.ts", snippet: ".from(\"invoices\")", count: 4, why: "STAYS — one small file with no tiers; new queries go in a dao/" },
  { file: "public-package/core.ts", snippet: ".from(\"parent_packages\")", count: 4, why: "STAYS — one small file with no tiers; new queries go in a dao/" },
];

const ALLOWED_INDEX_IMPORTS: Entry[] = [
];

const ALLOWED_CLOCK: Entry[] = [
  { file: "generate-invoices/domain/emailDelivery.ts", snippet: "? { invoice_email_sent_at: new Date().toISOString(), invoice_email_claimed_at: null }", count: 1, why: "STAYS — the settle's own sent-at stamp (moved at B10)" },
  { file: "generate-invoices/domain/emailDelivery.ts", snippet: "const wait = lastResendStart + spacing - Date.now();", count: 1, why: "STAYS — resendGate's rate clock (plan §5: allow-listed; moved at B10)" },
  { file: "generate-invoices/domain/emailDelivery.ts", snippet: "lastResendStart = Date.now();", count: 1, why: "STAYS — resendGate's rate clock (plan §5: allow-listed; moved at B10)" },
  { file: "credit-note-emails/domain/notes.ts", snippet: "? { email_sent_at: new Date().toISOString(), email_claimed_at: null }", count: 1, why: "STAYS — the settle's own sent-at stamp (moved at B12)" },
];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const e of Deno.readDirSync(dir)) {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory) {
      if (e.name === "bench" || e.name === "node_modules" || e.name === "test") continue;
      out.push(...walk(p));
    } else if (e.name.endsWith(".ts") && !e.name.endsWith(".test.ts")) {
      out.push(p);
    }
  }
  return out.sort();
}

const rel = (p: string) => p.slice(ROOT.length + 1);

function codeLines(src: string): string[] {
  const out: string[] = [];
  let inBlock = false;
  for (const raw of src.split("\n")) {
    let line = raw;
    if (inBlock) {
      const end = line.indexOf("*/");
      if (end < 0) { out.push(""); continue; }
      line = line.slice(end + 2);
      inBlock = false;
    }
    const start = line.search(/(^|\s)\/\*/);
    if (start >= 0 && !line.slice(start).includes("*/")) {
      line = line.slice(0, start);
      inBlock = true;
    }
    line = line.replace(/(^|\s)\/\/.*$/, "$1");
    out.push(line.trim());
  }
  return out;
}

const DATA = /\.from\(\s*["'`]|\.rpc\(|\.auth\.|\bfetch\(/;
const DOMAIN_ONLY = /\bcreateClient\b/;
const CLOCK = /new Date\(\s*\)|\bDate\.now\(\s*\)/;
const IMPORT = /^(?:import|export)\b[^;]*?\bfrom\s*["']([^"']+)["']|^import\s*["']([^"']+)["']/;

type Hit = { file: string; line: string };

function scan(): { files: string[]; data: Hit[]; clock: Hit[]; indexImports: Hit[]; domainBad: Hit[]; daoBad: Hit[] } {
  const files = SCOPE.flatMap((fn) => walk(`${ROOT}/${fn}`)).map(rel);
  const data: Hit[] = [], clock: Hit[] = [], indexImports: Hit[] = [], domainBad: Hit[] = [], daoBad: Hit[] = [];
  for (const file of files) {
    const fn = file.split("/")[0];
    const tier = file.split("/")[1];
    const src = Deno.readTextFileSync(`${ROOT}/${file}`);
    const joined = src.replace(/^(?:import|export)\s[^;()]*?\bfrom\s*["'][^"']+["'];?/gms, (m) => m.replace(/\s*\n\s*/g, " "));
    for (const line of codeLines(joined)) {
      if (!line) continue;
      const imp = line.match(IMPORT);
      const spec = imp ? (imp[1] ?? imp[2]) : null;
      if (tier === "domain") {
        if (DATA.test(line) || DOMAIN_ONLY.test(line)) domainBad.push({ file, line });
        if (spec && /supabase-js/.test(spec) && !/^(import|export)\s+type\b/.test(line)) domainBad.push({ file, line });
        if (CLOCK.test(line)) clock.push({ file, line });
      } else if (tier === "dao") {
        if (spec && /(^|\/)domain\//.test(spec)) daoBad.push({ file, line });
      } else if (DATA.test(line)) {
        data.push({ file, line });
      }
      if (file === `${fn}/index.ts` && spec) {
        const ok = /^npm:@supabase\/supabase-js@/.test(spec) || spec.startsWith("../_shared/") ||
          /^\.\/(dao|domain)\//.test(spec) || spec === "./types.ts" || spec === "./constants.ts" ||
          FACADES[fn].includes(spec);
        if (!ok) indexImports.push({ file, line });
      }
    }
  }
  return { files, data, clock, indexImports, domainBad, daoBad };
}

function settle(hits: Hit[], ledger: Entry[]): { uncovered: Hit[]; wrong: string[] } {
  const used = new Map<Entry, number>();
  const uncovered: Hit[] = [];
  for (const h of hits) {
    const e = ledger
      .filter((x) => x.file === h.file && h.line.includes(x.snippet))
      .sort((a, b) => b.snippet.length - a.snippet.length)[0];
    if (e) used.set(e, (used.get(e) ?? 0) + 1);
    else uncovered.push(h);
  }
  const wrong = ledger
    .filter((e) => (used.get(e) ?? 0) !== e.count)
    .map((e) => `${e.file} ${JSON.stringify(e.snippet)}: ledger says ${e.count}, found ${used.get(e) ?? 0}`);
  return { uncovered, wrong };
}

const fmt = (hits: Hit[]) => hits.map((h) => `  ${h.file}: ${h.line}`).join("\n");

if (Deno.env.get("FENCE_PRINT")) {
  const s = scan();
  for (const [name, hits] of [["DATA", s.data], ["INDEX", s.indexImports], ["CLOCK", s.clock]] as const) {
    const counts = new Map<string, number>();
    for (const h of hits) counts.set(`${h.file}\u0000${h.line}`, (counts.get(`${h.file}\u0000${h.line}`) ?? 0) + 1);
    console.log(`// ${name}: ${hits.length} lines`);
    for (const [k, n] of counts) {
      const [file, line] = k.split("\u0000");
      console.log(`  { file: ${JSON.stringify(file)}, snippet: ${JSON.stringify(line)}, count: ${n}, why: "" },`);
    }
  }
}

Deno.test("fence: every SCOPE folder exists and has source", () => {
  for (const fn of SCOPE) {
    const n = walk(`${ROOT}/${fn}`).length;
    if (n === 0) throw new Error(`${fn}: no source files found — the scan would pass vacuously`);
  }
  const functions = [...Deno.readDirSync(ROOT)]
    .filter((e) => e.isDirectory && [...Deno.readDirSync(`${ROOT}/${e.name}`)].some((f) => f.name === "index.ts"))
    .map((e) => e.name);
  assertEquals(functions.sort(), SCOPE.toSorted(), "a function is missing from SCOPE, so no fence reads it");
});

Deno.test("fence 1: domain/ never touches the network", () => {
  const { domainBad } = scan();
  assertEquals(domainBad, [], `domain/ must hand data access to dao/:\n${fmt(domainBad)}`);
});

Deno.test("fence 2: dao/ never imports domain/", () => {
  const { daoBad } = scan();
  assertEquals(daoBad, [], `dao/ imports domain/:\n${fmt(daoBad)}`);
});

Deno.test("fence 3: data access outside dao/ only where the ledger pins it", () => {
  const { uncovered } = settle(scan().data, ALLOWED_DATA_ACCESS);
  assertEquals(uncovered, [], `unpinned data access outside dao/ — move it to dao/:\n${fmt(uncovered)}`);
});

Deno.test("fence 4: index.ts imports only its tiers, _shared, supabase-js and its facades", () => {
  const { uncovered } = settle(scan().indexImports, ALLOWED_INDEX_IMPORTS);
  assertEquals(uncovered, [], `index.ts imports outside the allowed set:\n${fmt(uncovered)}`);
});

Deno.test("fence 5: resendGate's state is declared exactly once", () => {
  for (const name of ["lastResendStart", "gateChain"]) {
    const decl = new RegExp(`^\\s*(let|var|const)\\s+${name}\\b`);
    const where: string[] = [];
    for (const fn of Deno.readDirSync(ROOT)) {
      if (!fn.isDirectory) continue;
      for (const f of walk(`${ROOT}/${fn.name}`)) {
        for (const line of codeLines(Deno.readTextFileSync(f))) if (decl.test(line)) where.push(rel(f));
      }
    }
    assertEquals(where.length, 1, `${name} declared ${where.length}× (${where.join(", ")}) — move it, never copy it`);
  }
});

Deno.test("fence 6: domain/ reads no clock except where the ledger pins it", () => {
  const { uncovered } = settle(scan().clock, ALLOWED_CLOCK);
  assertEquals(uncovered, [], `a clock read in domain/ — take \`now\` as an input:\n${fmt(uncovered)}`);
});

Deno.test("fence: every ledger entry matches exactly its count (the ledgers only shrink)", () => {
  const s = scan();
  const wrong = [
    ...settle(s.data, ALLOWED_DATA_ACCESS).wrong,
    ...settle(s.indexImports, ALLOWED_INDEX_IMPORTS).wrong,
    ...settle(s.clock, ALLOWED_CLOCK).wrong,
  ];
  assertEquals(wrong, [], `stale ledger entries — lower or delete them:\n  ${wrong.join("\n  ")}`);
});
