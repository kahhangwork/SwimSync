import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const HOOKS = ["block-shell-traps.sh", "block-git-stash.sh"].map((h) => join(ROOT, ".claude/hooks", h));
const DOCS = [".claude/skills/*.md", "docs/WORKTREES.md", "docs/DEPLOYMENT.md", "docs/TESTING.md", "LOCAL_DEV_GUIDE.md", "CLAUDE.md"];
const FLOOR = 40;

const broken = (why) => {
  console.error(`✗ check-doc-commands is broken: ${why}`);
  process.exit(2);
};

export function blocksOf(md) {
  const blocks = [];
  let open = null;
  md.split("\n").forEach((raw, i) => {
    const fence = /^([\s>]*)(`{3,})\s*(\w*)/.exec(raw);
    if (!open) {
      if (fence) open = { prefix: fence[1], ticks: fence[2].length, shell: /^(bash|sh|shell|zsh)$/.test(fence[3]), line: i + 2, lines: [] };
      return;
    }
    if (fence && fence[2].length >= open.ticks && !fence[3]) {
      if (open.shell) blocks.push({ line: open.line, text: open.lines.join("\n") });
      open = null;
      return;
    }
    open.lines.push(raw.startsWith(open.prefix) ? raw.slice(open.prefix.length) : raw.replace(/^[\s>]+/, ""));
  });
  return blocks;
}

export function commandsOf({ text, line }) {
  const out = [];
  let cmd = "", quote = "", heredoc = null, at = line, start = line;
  const end = () => {
    if (cmd.trim()) out.push({ line: start, text: cmd.trim() });
    cmd = "";
  };
  for (const src of text.split("\n")) {
    if (!cmd) start = at;
    at++;
    if (heredoc) {
      cmd += `${src}\n`;
      if (src.trim() === heredoc) {
        heredoc = null;
        end();
      }
      continue;
    }
    let i = 0;
    for (; i < src.length; i++) {
      const c = src[i];
      if (c === "\\" && quote !== "'") {
        cmd += c + (src[++i] ?? "");
        continue;
      }
      if (quote) {
        if (c === quote) quote = "";
      } else if (c === "'" || c === '"') quote = c;
      else if (c === "#" && (i === 0 || /[\s;&|(]/.test(src[i - 1]))) break;
      cmd += c;
    }
    const doc = !quote && /(?<!<)<<-?\s*(["']?)(\w+)\1/.exec(src.slice(0, i));
    if (doc) heredoc = doc[2];
    if (quote || heredoc || /\\$/.test(src.slice(0, i))) cmd += "\n";
    else end();
  }
  end();
  return out;
}

const box = mkdtempSync(join(tmpdir(), "doc-commands-"));
process.on("exit", () => rmSync(box, { recursive: true, force: true }));
writeFileSync(join(box, "pgrep"), "#!/bin/sh\nexit 1\n");
chmodSync(join(box, "pgrep"), 0o755);
const env = { ...process.env, PATH: box + delimiter + process.env.PATH, GIT_CEILING_DIRECTORIES: dirname(box) };

function refusal(command) {
  for (const hook of HOOKS) {
    const run = spawnSync("bash", [hook], { cwd: box, env, encoding: "utf8", input: JSON.stringify({ tool_input: { command } }) });
    if (run.status === 2) return run.stderr.trim();
    if (run.status !== 0) broken(`${hook} exited ${run.status} on: ${command}\n${run.stderr}`);
  }
  return null;
}

export function refusalsIn(md) {
  const hits = [];
  for (const block of blocksOf(md)) {
    const commands = commandsOf(block);
    const whole = refusal(commands.map((c) => c.text).join("\n"));
    if (!whole) continue;
    const each = commands.map((c) => ({ ...c, why: refusal(c.text) })).filter((c) => c.why);
    hits.push(...(each.length ? each : [{ line: block.line, text: commands[0].text, why: whole }]));
  }
  return hits;
}

const doc = (body, lang = "bash") => `Text\n\n\`\`\`${lang}\n${body}\n\`\`\`\n`;
const CANARIES = [
  [doc("cd x\nsupabase db reset   # fresh start"), [5]],
  [doc("# it's a note: supabase db reset\nscripts/db-reset.sh"), []],
  [doc("# don't skip this\nsupabase db reset"), [5]],
  [doc("git stash"), [4]],
  [doc("git stash", "markdown"), []],
  ["Never run `supabase db reset` by hand.\n", []],
  ["> ```bash\n> supabase db reset\n> ```\n", [2]],
  ["  1. Do it:\n     ```bash\n     git stash pop\n     ```\n", [3]],
  [doc('Q="docker exec db"\n$Q -c x'), [4]],
  [doc("git commit -F - <<'MSG'\nsupabase db reset\nMSG\ngit stash"), [7]],
  [doc("git reset --hard origin/main\ngit rm SwimChapterApp/a.ts"), []],
];
for (const [md, want] of CANARIES) {
  const got = refusalsIn(md).map((h) => h.line);
  if (got.join() !== want.join()) broken(`self-test gave lines [${got}], want [${want}]:\n${md}`);
}

const files = execFileSync("git", ["-C", ROOT, "ls-files", "-z", "--", ...DOCS], { encoding: "utf8" }).split("\0").filter((f) => f && existsSync(join(ROOT, f)));
let scanned = 0;
const problems = [];
for (const file of files) {
  const md = readFileSync(join(ROOT, file), "utf8");
  scanned += blocksOf(md).length;
  for (const h of refusalsIn(md)) problems.push(`✗ ${file}:${h.line}: our own hook refuses \`${h.text.split("\n")[0]}\`\n    ${h.why}`);
}
if (scanned < FLOOR) broken(`scanned only ${scanned} command block(s), want at least ${FLOOR}`);
for (const p of problems) console.log(p);
if (problems.length) process.exit(1);
console.log(`✓ doc commands: ${scanned} command block(s) in ${files.length} file(s), none refused by our hooks`);
