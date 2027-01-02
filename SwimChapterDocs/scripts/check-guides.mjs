import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { filesIn, pathOf, problems, screenText } from "./guides.mjs";

const HERE = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = process.env.SWIMSYNC_REPO ?? join(HERE, "..");
const DOCS = join(HERE, "src/content/docs");
const FLOOR = 20;

const admin = screenText(["app", "components", "lib"].map((d) => join(REPO, "SwimChapterAdmin", d)));
const app = screenText(["app", "components", "features", "lib"].map((d) => join(REPO, "SwimChapterApp", d)));
const only = process.argv[2];
const guides = filesIn(DOCS, (f) => /\.mdx?$/.test(f)).map((f) => ({ path: pathOf(f, DOCS), text: readFileSync(f, "utf8") }));

if (guides.length < FLOOR && !only) {
  console.error(`✗ only ${guides.length} guides found, expected at least ${FLOOR}`);
  process.exit(2);
}
const found = problems(guides, (path) => (path.startsWith("/admin/") ? admin : app)).filter((p) => !only || p.startsWith(only));
for (const p of found) console.error(`✗ ${p}`);
if (found.length) {
  console.error("\nBold is only for words shown on a screen, copied exactly. Fix the guide, or take the bold off.");
  process.exit(1);
}
console.log(`✓ ${guides.length} guides: every bold name is on a screen and every link works`);
