import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { nowNamed } from "./folder-names.mjs";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const req = createRequire(join(ROOT, "tools/eslint/package.json"));

export const SCOPE = [
  "SwimChapterApp/", "SwimChapterAdmin/", "supabase/functions/", "supabase/tests/", "supabase/migrations/",
  ".claude/skills/run-ui-playwright/drivers/", "scripts/", ".claude/hooks/", ".githooks/", "tools/eslint/",
];
const EXCLUDE = [/(^|\/)node_modules\//, /(^|\/)database\.types\.ts$/, /^SwimChapterApp\/nativewind-env\.d\.ts$/, /^supabase\/rollback\//];

export function langOf(named) {
  const path = nowNamed(named);
  if (!SCOPE.some((p) => path.startsWith(p)) || EXCLUDE.some((r) => r.test(path))) return null;
  if (/\.(tsx?|jsx?|mjs|cjs)$/.test(path)) return "js";
  if (/\.sql$/.test(path)) return "sql";
  if (/\.sh$/.test(path) || path.startsWith(".githooks/")) return "sh";
  return null;
}

let markers;
export function loadMarkers() {
  if (markers) return markers;
  markers = readFileSync(join(ROOT, "scripts/comment-markers.txt"), "utf8").split("\n")
    .filter((l) => l.trim() && !l.startsWith("#"))
    .map((l) => {
      const [id, lang, re, owner] = l.split("\t");
      if (!id || !lang || !re) throw new Error(`comment-markers.txt: bad row: ${l}`);
      return { id, lang, re: new RegExp(re), owner };
    });
  return markers;
}

export function markerOf(body, lang) {
  for (const m of loadMarkers()) {
    if ((m.lang === "any" || m.lang === lang) && m.re.test(body)) return m.id;
  }
  return null;
}

export const EXCEPTION_RE = /^comment-ok: (.+) — until (\d{4}-\d{2}-\d{2}) — approved (\S+)$/;
export const APPROVERS = ["kahhangwork"];
export const BLACKOUT = ["2026-12-25", "2027-01-15"];

export function exceptionProblem(body, today) {
  const m = EXCEPTION_RE.exec(body);
  if (!m) return "malformed: want `comment-ok: <reason> — until YYYY-MM-DD — approved <handle>`";
  const [, , until, who] = m;
  if (!APPROVERS.includes(who)) return `approver ${who} is not on the allowlist (${APPROVERS.join(", ")})`;
  if (until >= BLACKOUT[0] && until <= BLACKOUT[1]) return `expiry ${until} falls in the ${BLACKOUT.join("…")} window`;
  if (today && until < today) return `expired ${until}`;
  return null;
}

let tsParser;
function jsComments(src, path) {
  tsParser ??= req("@typescript-eslint/parser");
  const ast = tsParser.parse(src, {
    comment: true, loc: true, range: true, ecmaVersion: "latest", sourceType: "module",
    jsx: /\.(tsx|jsx)$/.test(path), filePath: path,
  });
  const out = [];
  if (src.startsWith("#!")) out.push({ line: 1, body: "!" + src.slice(2, src.indexOf("\n") >>> 0).trim(), kind: "Shebang", range: [0, src.indexOf("\n")] });
  for (const c of ast.comments) {
    const lines = c.type === "Block" ? c.value.split("\n") : [c.value];
    const body = lines.map((l) => l.replace(/^\s*\*?/, "").trim()).filter(Boolean).join(" ").trim();
    out.push({ line: c.loc.start.line, endLine: c.loc.end.line, body, kind: c.type, range: c.range });
  }
  return out;
}

function sqlComments(src, lits = []) {
  const out = [];
  let i = 0, line = 1;
  const n = src.length;
  const bump = (from, to) => { for (let k = from; k < to; k++) if (src[k] === "\n") line++; };
  const scan = (end, depth) => {
    while (i < end) {
      const c = src[i], d = src[i + 1];
      if (c === "-" && d === "-") {
        let j = src.indexOf("\n", i); if (j < 0 || j > end) j = end;
        out.push({ line, body: src.slice(i + 2, j).trim(), kind: "Line", range: [i, j] });
        i = j; continue;
      }
      if (c === "/" && d === "*") {
        let j = i + 2, lvl = 1;
        while (j < end && lvl) {
          if (src[j] === "/" && src[j + 1] === "*") { lvl++; j += 2; }
          else if (src[j] === "*" && src[j + 1] === "/") { lvl--; j += 2; }
          else j++;
        }
        const body = src.slice(i + 2, j - 2).split("\n").map((l) => l.replace(/^\s*\*?/, "").trim()).filter(Boolean).join(" ");
        out.push({ line, body, kind: "Block", range: [i, j] });
        bump(i, j); i = j; continue;
      }
      if (c === "'" || ((c === "E" || c === "e") && d === "'" && !/[\w$]/.test(src[i - 1] ?? ""))) {
        const esc = c !== "'";
        let j = i + (esc ? 2 : 1);
        while (j < end) {
          if (esc && src[j] === "\\") { j += 2; continue; }
          if (src[j] === "'") { if (src[j + 1] === "'") { j += 2; continue; } j++; break; }
          j++;
        }
        lits.push([i, j]); bump(i, j); i = j; continue;
      }
      if (c === '"') {
        let j = i + 1;
        while (j < end) { if (src[j] === '"') { if (src[j + 1] === '"') { j += 2; continue; } j++; break; } j++; }
        lits.push([i, j]); bump(i, j); i = j; continue;
      }
      if (c === "$" && !/[\w$]/.test(src[i - 1] ?? "")) {
        const m = /^\$([A-Za-z_][A-Za-z_0-9]*)?\$/.exec(src.slice(i, i + 64));
        if (m) {
          const tag = m[0];
          const close = src.indexOf(tag, i + tag.length);
          const stop = close < 0 || close > end ? end : close;
          const before = src.slice(Math.max(0, i - 40), i);
          const isBody = depth === 0 && /\b(AS|DO)\s*$/i.test(before);
          if (isBody) {
            bump(i, i + tag.length); i += tag.length;
            scan(stop, depth + 1);
            i = Math.min(end, stop + tag.length);
          } else {
            const j = Math.min(end, stop + tag.length);
            lits.push([i, j]); bump(i, j); i = j;
          }
          continue;
        }
      }
      if (c === "\n") line++;
      i++;
    }
  };
  scan(n, 0);
  return out;
}

function shComments(src) {
  const out = [];
  const n = src.length;
  let i = 0, line = 1, q = null, pending = [], depth = 0;
  if (src.startsWith("#!")) {
    const e = src.indexOf("\n") < 0 ? n : src.indexOf("\n");
    out.push({ line: 1, body: src.slice(1, e).trim(), kind: "Shebang", range: [0, e] });
    i = e;
  }
  const skipHeredocs = () => {
    while (pending.length) {
      const { tag, dash } = pending.shift();
      for (;;) {
        if (i >= n) return;
        let e = src.indexOf("\n", i); if (e < 0) e = n;
        const l = src.slice(i, e);
        i = Math.min(n, e + 1); line++;
        if ((dash ? l.replace(/^\t+/, "") : l) === tag) break;
      }
    }
  };
  const stack = [];
  while (i < n) {
    const c = src[i];
    if (q === "'") { if (c === "'") q = null; else if (c === "\n") line++; i++; continue; }
    if (q === "$'") { if (c === "\\") { i += 2; continue; } if (c === "'") q = null; else if (c === "\n") line++; i++; continue; }
    if (q === '"') {
      if (c === "\\") { i += 2; continue; }
      if (c === "$" && src[i + 1] === "(") { stack.push({ q: '"', depth: 1 }); q = null; i += 2; continue; }
      if (c === '"') q = null; else if (c === "\n") line++;
      i++; continue;
    }
    if (c === "\\") { if (src[i + 1] === "\n") line++; i += 2; continue; }
    if (stack.length && c === "(") { stack[stack.length - 1].depth++; i++; continue; }
    if (stack.length && c === ")") {
      const top = stack[stack.length - 1];
      if (--top.depth === 0) { stack.pop(); q = top.q; }
      i++; continue;
    }
    if (c === "$" && src[i + 1] === "(") { stack.push({ q: null, depth: 1 }); i += 2; continue; }
    if (c === "$" && src[i + 1] === "'") { q = "$'"; i += 2; continue; }
    if (c === "'" || c === '"') { q = c; i++; continue; }
    if (c === "<" && src[i + 1] === "<" && src[i + 2] !== "<") {
      const m = /^<<(-?)\s*(['"]?)([A-Za-z_][A-Za-z_0-9]*)\2/.exec(src.slice(i, i + 80));
      if (m) { pending.push({ tag: m[3], dash: m[1] === "-" }); i += m[0].length; continue; }
    }
    if (c === "#" && (i === 0 || /[\s;|&()]/.test(src[i - 1])) && src[i - 1] !== "$") {
      let e = src.indexOf("\n", i); if (e < 0) e = n;
      out.push({ line, body: src.slice(i + 1, e).replace(/^#+/, "").trim(), kind: "Line", range: [i, e] });
      i = e; continue;
    }
    if (c === "\n") { line++; i++; if (pending.length) skipHeredocs(); continue; }
    i++;
  }
  return out;
}

export function sqlNormalised(src) {
  const lits = [];
  const cs = sqlComments(src, lits);
  const spans = [...cs.map((c) => [c.range[0], c.range[1], "c"]), ...lits.map(([x, y]) => [x, y, "l"])].sort((p, q) => p[0] - q[0]);
  const parts = [];
  let code = "", i = 0;
  for (const [x, y, k] of spans) {
    if (x < i) continue;
    code += src.slice(i, x);
    if (k === "c") code += " ";
    else { parts.push(code.replace(/\s+/g, " "), src.slice(x, y)); code = ""; }
    i = y;
  }
  parts.push((code + src.slice(i)).replace(/\s+/g, " "));
  return parts.join("\u0000").trim();
}

export function sqlCommentRanges(src) {
  return sqlComments(src);
}

export function commentsOf(src, path, lang = langOf(path)) {
  const raw = lang === "js" ? jsComments(src, path) : lang === "sql" ? sqlComments(src) : lang === "sh" ? shComments(src) : [];
  return raw.map((c) => {
    const named = markerOf(c.body, lang);
    const marker = c.kind === "Shebang" ? "shebang" : named === "shebang" ? null : named;
    return { ...c, marker, prose: !marker };
  });
}

const CANARIES = [
  ["a.sql", "SELECT 'a--b';", 0],
  ["a.sql", "SELECT E'\\'--';", 0],
  ["a.sql", "SELECT $x$--$x$;", 0],
  ["a.sql", "SELECT 1; -- real", 1],
  ["a.sql", "/* a /* b */ c */ SELECT 1;", 1],
  ["a.sql", "CREATE FUNCTION f() RETURNS int AS $$ BEGIN -- inside\n RETURN 1; END $$ LANGUAGE plpgsql;", 1],
  ["a.sql", "CREATE FUNCTION f() RETURNS text AS $$ SELECT $re$--x$re$ $$ LANGUAGE sql;", 0],
  ["a.sql", "SELECT now(); -- clock: stamp", 0],
  ["a.sh", "#!/usr/bin/env bash\necho 'a # b' \"c # d\" $#\ncat <<EOF\n# data\nEOF\n# real", 1],
  ["a.sh", "x=1 # grep-q-ok: probe", 0],
  ["a.sh", "s=\"$(printf '%s' \"$c\" | perl -pe 's/a//g;  # perl')\" # real\ny=\"$(echo \"x #>> y\")\"", 1],
  ["a.sh", "awk '\n# not a comment\n{print}' f\n# real", 1],
  ["a.sh", "cat <<-'E'\n\t# data\n\tE\necho $'#x' \\#y # real", 1],
  ["a.tsx", "const s = '// no'; const t = `/* no */ ${1}`;\nexport const C = () => <div>{/* yes */}a // text</div>;", 1],
  ["a.ts", "// clock: pinnable\nconst x = 1; /* y */", 1],
  ["a.mjs", "// !/ a story\nconst x = 1;", 1],
  ["a.sh", "#!/usr/bin/env bash\n#!/ a story", 1],
  ["a.mjs", "#!/usr/bin/env node\nconst r = /\\/\\/ no/;", 0],
];

export function selfTest() {
  const bad = [];
  for (const [path, src, want] of CANARIES) {
    const lang = path.endsWith(".sql") ? "sql" : path.endsWith(".sh") ? "sh" : "js";
    const got = commentsOf(src, path, lang).filter((c) => c.prose).length;
    if (got !== want) bad.push(`${path}: ${JSON.stringify(src)} → ${got} prose comment(s), want ${want}`);
  }
  return bad;
}
