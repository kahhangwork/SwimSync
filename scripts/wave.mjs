import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, constants, mkdtempSync, realpathSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = process.cwd();
const privateDir = () => realpathSync(mkdtempSync(join(tmpdir(), "swimsync-wave-")));
const git = (cwd, ...args) => execFileSync("git", args, {cwd, maxBuffer: 32 << 20});
const text = (...args) => git(root, ...args).toString().trim();
function pinned(base) {
  if (!/^[a-f0-9]{40}$/.test(base) || text("rev-parse", "HEAD") !== base) throw Error("Unexpected HEAD");
}
function visibleIndex() {
  if (git(root, "ls-files", "-v", "-z").toString().split("\0").some(line => line && !line.startsWith("H ")))
    throw Error("Resolve hidden or unmerged index entries first");
}
function open(base) {
  pinned(base);
  visibleIndex();
  if (text("status", "--porcelain", "--untracked-files=all")) throw Error("Source dirty");
  const dir = privateDir();
  git(dir, "init", "-q");
  writeFileSync(join(dir, ".git/swimsync-candidate"), base, {flag:"wx"});
  git(dir, "config", "core.hooksPath", ".githooks");
  git(dir, "fetch", "-q", "--depth=1", "--no-tags", "--no-write-fetch-head", "--no-recurse-submodules", root, base);
  git(dir, "checkout", "-q", "--detach", base);
  pinned(base);
  if (git(dir, "remote").length || git(dir, "rev-parse", "HEAD").toString().trim() !== base ||
      git(dir, "status", "--porcelain").length) throw Error("Unexpected candidate state");
  return {dir, base};
}
function freeze(base, paths) {
  pinned(base);
  visibleIndex();
  const tree = text("write-tree");
  if (text("ls-files", "--others", "--exclude-standard")) throw Error("Unexpected untracked files");
  if (text("diff", "--name-only")) throw Error("Unexpected unstaged files");
  const diff = ["diff", "--cached", "--no-renames", "--no-color", "--no-ext-diff", "--no-textconv", base];
  const names = git(root, ...diff, "--name-only", "-z").toString().split("\0").slice(0, -1);
  if (!names.length || names.length !== paths.length || names.some(name =>
    !paths.includes(name) || !/^(SwimSyncAdmin\/app\/\(admin\)|SwimSyncApp\/(app|features))\/[^/]+\/.+\.(tsx?|jsx?)$/.test(name) ||
    /\/(api|auth|admins|platform|claims|permissions|payments|billing|paynow|_layout|route)([./-]|$)/i.test(name) || /[\t\r\n]/.test(name)))
    throw Error("Check exact app source and test ownership");
  try {
    execFileSync("bash", [fileURLToPath(new URL("./check-unattended-scope.sh", import.meta.url)), "--paths"],
      {input:names.join("\n") + "\n", stdio:["pipe","pipe","pipe"]});
  } catch {
    throw Error("Use strict verification for protected or unclassified paths");
  }
  const raw = text(...diff, "--raw");
  if (raw.split("\n").some(row => !/^:(100644|000000) (100644|000000) /.test(row))) throw Error("Unexpected file mode");
  const flags = ["--diff-algorithm=myers", "--no-indent-heuristic", "-U3", "--inter-hunk-context=0", "--binary", "--full-index", "--src-prefix=a/", "--dst-prefix=b/"];
  const bytes = git(root, ...diff, ...flags);
  if (!bytes.equals(git(root, ...diff.filter(arg => arg !== "--cached"), ...flags)))
    throw Error("Working diff differs from staged patch");
  pinned(base);
  if (tree !== text("write-tree")) throw Error("Index moved");
  const patch = join(privateDir(), "candidate.patch");
  writeFileSync(patch, bytes, {mode:0o600, flag:"wx"});
  return {base, tree, digest:createHash("sha256").update(bytes).digest("hex"), patch, names};
}
function metrics(action, dir, kind, tokens) {
  const file = join(dir, "events.jsonl");
  if (action === "event") {
    if (!/^(start|engineer|reuse|slice|review|recheck|suite|verifier|driver|retry|regression|pause|resume|finish)$/.test(kind) ||
        (tokens !== undefined && (!/^\d+$/.test(tokens) || !Number.isSafeInteger(Number(tokens))))) throw Error("Invalid event");
    const event = {kind, ms:Date.now(), head:text("rev-parse", "HEAD"), tokens:tokens === undefined ? null : Number(tokens)};
    const flag = kind === "start" ? "wx" : constants.O_APPEND | constants.O_WRONLY | constants.O_NOFOLLOW;
    appendFileSync(file, JSON.stringify(event) + "\n", {flag, mode:0o600});
    return event;
  }
  const events = readFileSync(file, "utf8").trim().split("\n").map(line => JSON.parse(line));
  if (events[0]?.kind !== "start") throw Error("Missing wave start");
  const counts = {};
  for (const {kind} of events) counts[kind] = (counts[kind] ?? 0) + 1;
  const samples = events.filter(e => e.tokens !== null);
  return {counts, elapsedMs:events.at(-1).ms - events[0].ms, tokenSamples:samples.length,
    reportedTokens:samples.length ? samples.reduce((total,e) => total + e.tokens, 0) : null};
}
function main(action, arg, ...rest) {
  if (process.env.SWIMSYNC_UNATTENDED || Object.keys(process.env).some(k => /^GIT_(DIR|COMMON_DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES)$/.test(k)))
    throw Error("Use a normal attended checkout");
  if (text("rev-parse", "--show-toplevel") !== root) throw Error("Run from repository root");
  if (action === "open" && !rest.length) return open(arg);
  if (action === "freeze") return freeze(arg, rest);
  if ((action === "summary" && !rest.length) || (action === "event" && [1,2].includes(rest.length))) return metrics(action, arg, ...rest);
  throw Error("Expected open BASE, freeze BASE FILE..., event DIR KIND [TOKENS] or summary DIR");
}
try {
  console.log(JSON.stringify(main(...process.argv.slice(2))));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
