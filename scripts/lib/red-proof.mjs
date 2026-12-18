import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { RULES, commitHits, selfTest } from "./script-traps.mjs";

const broken = (why) => {
  console.error(`✗ red-proof is broken: ${why}`);
  process.exit(2);
};
const git = (args, input) => execFileSync("git", args, { encoding: "utf8", input, maxBuffer: 64 << 20, stdio: ["pipe", "pipe", "pipe"] });

const [file, ...rest] = process.argv.slice(2);
if (!file || file.startsWith("-") || rest.length) {
  console.error("usage: check-red-proof.sh <commit message file>   (reads the staged files of the repository it runs in)");
  process.exit(2);
}

const canaries = selfTest();
if (canaries.length) broken(canaries.join("; "));

let raw;
try {
  raw = readFileSync(file, "utf8");
} catch (e) {
  broken(`cannot read the message file: ${e.message}`);
}

const merging = () => {
  try {
    git(["rev-parse", "--verify", "--quiet", "MERGE_HEAD"]);
    return true;
  } catch {
    return false;
  }
};

let message, changes;
try {
  if (merging()) {
    console.log("✓ red proof: a merge commit, not checked");
    process.exit(0);
  }
  const lines = raw.split("\n");
  const cut = lines.findIndex((l) => /^\S+ -{24} >8 -{24}$/.test(l));
  message = git(["stripspace", "--strip-comments"], (cut < 0 ? lines : lines.slice(0, cut)).join("\n"));
  const fields = git(["diff", "--cached", "--no-renames", "--name-status", "-z"]).split("\0").filter(Boolean);
  changes = Array.from({ length: fields.length / 2 }, (_, i) => [fields[2 * i], fields[2 * i + 1]]);
} catch (e) {
  broken(e.stderr || e.message);
}

const [head, ...paragraphs] = message.split(/\n\n+/);
const hits = commitHits(head.trim().replace(/\n/g, " "), paragraphs.join("\n\n"), changes);
for (const h of hits) console.error(`✗ this commit: ${h.rule} — ${h.detail}\n    ${RULES[h.rule]}`);
if (hits.length) process.exit(1);
console.log(`✓ red proof: ${changes.length} staged file(s), nothing to refuse`);
