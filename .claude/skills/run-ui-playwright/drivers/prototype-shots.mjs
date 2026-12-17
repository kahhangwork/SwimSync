import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { ADMIN, EXPO, gotoAuthed, launch, loginAdmin, loginExpo, pressByText, settleForMeasurement, waitForAny } from "./lib.mjs";

const USAGE = `usage: node prototype-shots.mjs --app admin|app --path /substitutes --until "<text only the loaded screen has>" [--variants a,b,c] [--as <seed email>] [--press "<label>"]...
Screenshots each variant of a prototype, then one sheet with them side by side. It loads no fixture and resets nothing.
A variant is whatever the code does with localStorage.getItem("prototype"), set to the letter before the page loads.
exit: 0 every variant was shot · 1 one was not, or two look the same · 2 refused`;

const stop = (msg) => {
  console.error(msg);
  process.exit(2);
};
let args;
try {
  args = parseArgs({
    options: {
      app: { type: "string" },
      path: { type: "string" },
      until: { type: "string" },
      variants: { type: "string", default: "a,b,c" },
      as: { type: "string", default: "coach@swimsync.test" },
      press: { type: "string", multiple: true, default: [] },
      help: { type: "boolean", short: "h" },
    },
  }).values;
} catch (e) {
  stop(`✗ ${e.message}\n${USAGE}`);
}
if (args.help) {
  console.log(USAGE);
  process.exit(0);
}
const variants = args.variants.split(",").filter(Boolean);
if (!["admin", "app"].includes(args.app) || !args.path?.startsWith("/") || !args.until) stop(USAGE);
if (variants.length < 2 || variants.length > 3) stop("✗ two or three variants: one is not a choice, and four are not compared");
if (new Set(variants).size !== variants.length || variants.some((v) => !/^[a-z0-9]+$/.test(v))) stop("✗ name each variant once, in lower-case letters or digits");
const branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { encoding: "utf8" }).trim();
if (!branch.startsWith("prototype/")) stop(`✗ on ${branch}: a prototype lives on a prototype/<name> branch`);
for (const base of [ADMIN, EXPO]) if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(base)) stop(`✗ ${base} is not a local server`);

const dir = mkdtempSync(join(tmpdir(), "prototype-"));
const mobile = args.app === "app";
const shots = [];
for (const v of variants) {
  const { browser, ctx, page } = await launch({ mobile });
  try {
    await ctx.addInitScript((x) => localStorage.setItem("prototype", x), v);
    if (mobile) await loginExpo(page, args.as);
    else await loginAdmin(page, args.as);
    await gotoAuthed(page, (mobile ? EXPO : ADMIN) + args.path);
    for (const label of args.press) {
      const named = { name: label, exact: true };
      if (mobile) await pressByText(page, label);
      else await page.getByRole("button", named).or(page.getByRole("link", named)).filter({ visible: true }).first().click();
    }
    await waitForAny(page.getByText(args.until));
    await settleForMeasurement(page);
    const file = join(dir, `${v}.png`);
    await page.screenshot({ path: file });
    shots.push({ v, file, png: readFileSync(file).toString("base64") });
    console.log(`✓ ${v}: ${file}`);
  } catch (e) {
    console.error(`✗ ${v}: ${e.message.split("\n")[0]}`);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

for (const [i, a] of shots.entries()) {
  for (const b of shots.slice(i + 1)) {
    if (a.png !== b.png) continue;
    console.error(`✗ ${a.v} and ${b.v} are the same picture — the code does not read localStorage "prototype" here`);
    process.exitCode = 1;
  }
}
if (shots.length > 1) {
  const width = mobile ? 420 : 900;
  const { browser, page } = await launch();
  await page.setViewportSize({ width: shots.length * (width + 24) + 24, height: 900 });
  await page.setContent(
    `<body style="margin:24px;display:flex;gap:24px;align-items:flex-start;font:600 24px system-ui">${shots.map((s) => `<div>${s.v.toUpperCase()}<br><img width="${width}" style="border:1px solid #d4d4d4" src="data:image/png;base64,${s.png}"></div>`).join("")}</body>`
  );
  const sheet = join(dir, "side-by-side.png");
  await page.screenshot({ path: sheet, fullPage: true });
  await browser.close();
  console.log(`side by side: ${sheet}`);
}
