import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const HERE = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(HERE, "../../.claude/skills/run-ui-playwright/drivers/lib.mjs"))("playwright-core");
const ADMIN = process.env.ADMIN_URL ?? "http://localhost:3000";
const APP = process.env.EXPO_URL ?? "http://localhost:8081";
const OUT = process.env.PICTURES_OUT ?? join(HERE, "../src/assets/screens");
mkdirSync(OUT, { recursive: true });

const runSql = (file) =>
  execFileSync("docker", ["exec", "-i", "supabase_db_SwimSync", "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-q"], { input: readFileSync(join(HERE, file)), stdio: ["pipe", "ignore", "inherit"] });

const cover = () => {
  document.querySelectorAll("nextjs-portal").forEach((e) => (e.style.display = "none"));
  for (const e of document.querySelectorAll("body *")) if (e.children.length === 0 && /^Live .*Build /.test(e.textContent)) e.style.visibility = "hidden";
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) walk.currentNode.data = walk.currentNode.data.replace(/9123 ?45\d\d/g, "9000 0000").replace(/201900000X/g, "YOUR UEN");
  document.querySelectorAll("input").forEach((e) => {
    if (/9123 ?45\d\d|201900000X/.test(e.value)) e.value = e.value.replace(/9123 ?45\d\d/, "9000 0000").replace("201900000X", "Your UEN");
  });
  for (const e of document.querySelectorAll('img[src^="data:"], [data-testid*="qr" i] svg, [aria-label*="QR" i] svg')) {
    const box = e.getBoundingClientRect();
    if (box.width < 100) continue;
    const label = document.createElement("div");
    label.textContent = "Sample";
    label.dataset.sample = "";
    label.style.cssText = `position:fixed;left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px;background:#f0f0f0;color:#404040;display:flex;align-items:center;justify-content:center;font:600 22px sans-serif;border-radius:8px;z-index:2147483647`;
    document.body.append(label);
  }
};

const uncover = () => document.querySelectorAll("[data-sample]").forEach((e) => e.remove());

async function open(context, kind, email) {
  const phone = kind === "app";
  const page = await context.newPage();
  const base = phone ? APP : ADMIN;
  const press = async (name, opts = {}) => {
    const target = opts.in ?? page;
    const role = target.getByRole("button", { name, exact: opts.exact ?? true });
    const found = (await role.count()) ? role : target.getByText(name, { exact: opts.exact ?? true });
    await found.locator("visible=true").nth(opts.nth ?? -1).click({ timeout: 8000 });
    await page.waitForTimeout(700);
  };
  const go = async (path) => {
    await page.goto(base + path, { waitUntil: phone ? "domcontentloaded" : "networkidle" });
    await page.waitForTimeout(phone ? 2500 : 700);
  };
  const shot = async (name, target, { height, width, menu = false } = {}) => {
    if (width) await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(400);
    await page.evaluate(cover);
    const size = page.viewportSize();
    const x = phone || menu ? 0 : await page.locator("aside, nav").first().evaluate((e) => e.getBoundingClientRect().right);
    const box = target ? await target.boundingBox() : { x, y: 0, width: size.width - x, height: size.height };
    const png = await page.screenshot({ clip: { ...box, height: Math.min(box.height, height ?? box.height) } });
    await sharp(png).webp({ quality: 82 }).toFile(join(OUT, `${name}.webp`));
    await page.evaluate(uncover);
    console.log("picture", name);
  };
  if (email) {
    await go("/login");
    await page.locator('input[type="email"], input[placeholder="you@email.com"]').first().fill(email);
    await page.locator('input[type="password"]').first().fill("password123");
    await press("Sign In");
    await page.waitForURL((u) => !u.pathname.endsWith("/login"), { timeout: 30000 });
    await page.waitForTimeout(1500);
  }
  return { page, press, go, shot, dialog: page.locator(".shadow-float.z-10, [role=dialog]").locator("visible=true").last(), menu: async (row, item) => { await row.getByRole("button", { name: /more actions/i }).last().click(); await page.locator("[data-row-menu]").getByRole("button", { name: item, exact: true }).click(); await page.waitForTimeout(700); } };
}

for (const url of [ADMIN, APP]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error(`Pictures only run on this computer, not on ${url}`);
}

const browser = await chromium.launch({ channel: "chrome" });
let failed = 0;
async function as(kind, email, steps) {
  const phone = kind === "app";
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 760 } : { width: 1080, height: 800 }, deviceScaleFactor: 2, isMobile: phone });
  let s;
  try {
    s = await open(context, kind, email);
  } catch (e) {
    failed++;
    console.error(`✗ could not sign in ${email ?? kind}: ${e.message.split("\n")[0]}`);
    await context.close();
    return;
  }
  s.page.setDefaultTimeout(9000);
  for (const [name, run] of Object.entries(steps)) {
    try {
      await run(s);
    } catch (e) {
      failed++;
      console.error(`✗ ${name}: ${e.message.split("\n").slice(0, 2).join(" ")}`);
      await s.page.screenshot({ path: join(tmpdir(), `picture-failed-${name}.png`) }).catch((x) => console.error(x.message));
    }
  }
  await context.close();
}

const day = (n) => new Date(Date.now() + n * 864e5 + 288e5).toISOString().slice(0, 10);
const row = (page, text) => page.locator("tr", { hasText: text });

runSql("demo-school-teardown.sql");
process.on("exit", () => {
  if (process.env.KEEP_DEMO !== "1") runSql("demo-school-teardown.sql");
});
process.on("SIGTERM", () => process.exit(1));
runSql("demo-school.sql");

await Promise.all([
as("app", undefined, {
  register: async ({ go, press, shot, page }) => { await go("/login"); await press("Register"); await page.getByRole("checkbox").click(); await press("Continue"); await shot("parent-register"); },
}),

as("admin", "jamie@example.com", {
  setup: async ({ go, shot }) => { await go("/settings/setup"); await shot("setup-checklist", null, { height: 640, menu: true }); },
  newClass: async ({ go, press, shot, dialog, page }) => {
    await go("/classes");
    await press("New Class");
    await dialog.locator("input").first().fill("Water babies");
    await dialog.locator("select").nth(0).selectOption({ label: "Coach Mei" });
    await dialog.locator("select").nth(1).selectOption({ label: "Tuesday" });
    await dialog.locator("select").nth(2).selectOption({ label: "Group" });
    await dialog.locator("select").nth(3).selectOption({ label: "Demo Pool" });
    await dialog.locator('input[type="time"]').nth(0).fill("16:00");
    await dialog.locator('input[type="time"]').nth(1).fill("17:00");
    await dialog.locator("input[placeholder=\"40\"]").fill("30");
    await page.waitForTimeout(200);
    await shot("new-class", dialog);
  },
  price: async ({ go, page, press, menu, shot, dialog }) => {
    await go("/classes");
    await menu(row(page, "Starters"), "Edit");
    await press("Change", { in: dialog, nth: 0 });
    await dialog.getByLabel(/New price/).fill("32");
    await dialog.getByLabel(/New price/).scrollIntoViewIfNeeded();
    await shot("price-change", dialog);
  },
  addStudent: async ({ go, press, shot, dialog }) => {
    await go("/students");
    await press("Add student");
    await dialog.locator("input").first().fill("Leo Chan");
    await dialog.locator("select").first().selectOption({ label: "Starters" });
    await press("Male", { in: dialog });
    await shot("add-student", dialog);
  },
  child: async ({ go, press, shot, dialog }) => { await go("/students"); await press("Emma Tan"); await press("Swimming", { in: dialog }); await shot("child-drawer", dialog, { height: 480 }); },
}),

as("admin", "jamie@example.com", {
  assign: async ({ go, press, shot, dialog, page }) => {
    await go("/unassigned");
    await press("Assign class");
    await dialog.locator("select").nth(0).selectOption({ label: "Coach Aidan" });
    await page.waitForTimeout(300);
    await dialog.locator("select").nth(1).selectOption({ index: 1 });
    await page.waitForTimeout(500);
    await shot("assign-class", dialog);
  },
  claim: async ({ go, shot }) => { await go("/claims"); await shot("parent-request", null, { height: 372 }); },
  assess: async ({ go, page, shot }) => { await go("/assessment"); await page.getByText("Starters").first().click(); await page.waitForTimeout(1200); await shot("assessment", null, { height: 560 }); },
  calendar: async ({ go, press, page, shot }) => { await go("/calendar"); await press("Week"); await page.waitForTimeout(900); await shot("calendar-week", null, { height: 400 }); },
  mark: async ({ go, press, page, shot }) => { await go("/lessons"); await press("Mark"); await page.waitForTimeout(1500); await shot("mark-lesson", null, { height: 620 }); },
}),

as("admin", "jamie@example.com", {
  cancel: async ({ go, press, shot, dialog }) => { await go(`/lessons/de300000-0000-0000-0000-0000000000c2/${day(2)}`); await press("Cancel this lesson"); await dialog.locator("textarea, input").first().fill("Pool closed for repairs"); await shot("cancel-lesson", dialog); },
  trial: async ({ go, press, shot, dialog, page }) => { await go("/trials"); await press("Book a trial"); await dialog.locator("select").nth(0).selectOption({ label: "Improvers" }); await page.waitForTimeout(500); await dialog.locator("select").nth(1).selectOption({ value: day(2) }); await shot("book-trial", dialog); },
  substitute: async ({ go, press, page, shot }) => { await go("/substitutes"); await page.locator("select").first().selectOption({ label: "Starters" }); await page.waitForTimeout(900); await press("Assign a substitute"); await shot("substitute", null, { height: 480 }); },
  beforeInvoices: async ({ go, shot }) => { await go("/invoices"); await shot("invoices-before", null, { height: 356 }); },
}),
]);

await as("admin", "jamie@example.com", {
  generate: async ({ go, page, press, dialog }) => {
    await go("/invoices");
    await press(/^Generate invoices for/, { exact: false });
    await press("Yes, generate");
    await page.waitForTimeout(6000);
  },
  reminders: async ({ go, press, shot, dialog }) => { await go("/invoices"); await press("WhatsApp reminders"); await shot("whatsapp-reminders", dialog); },
});

await Promise.all([
as("app", "sarah@example.com", {
  home: async ({ shot }) => shot("parent-home"),
  lesson: async ({ go, page, shot, press }) => { await go("/home"); await press("Can't make it"); await page.waitForTimeout(700); await shot("parent-cant-make-it"); },
  pay: async ({ go, press, page, shot }) => {
    await go("/billing");
    await press("Pay");
    await page.waitForTimeout(1500);
    await shot("parent-pay");
    await press("I've paid");
    await press("Yes, I've paid");
    await page.waitForTimeout(1500);
  },
  buy: async ({ go, page, shot }) => { await go("/billing"); await page.getByText("10 lessons, S$280.00").locator("visible=true").last().click(); await page.waitForTimeout(900); await shot("parent-buy-package"); },
  addChild: async ({ go, page, shot, press }) => { await go("/profile"); await press("Add a child"); await page.waitForTimeout(1200); await shot("parent-add-child"); },
}),

as("app", "daniel@example.com", {
  order: async ({ go, page, press }) => { await go("/billing"); await page.getByText("10 lessons, S$280.00").locator("visible=true").last().click(); await page.waitForTimeout(900); await press(/^Pay S\$/, { exact: false }); await page.waitForTimeout(2000); await press("I've paid"); await press("Yes, I've paid"); await page.waitForTimeout(1500); },
}),

as("app", "aidan@example.com", {
  today: async ({ shot, press, page }) => {
    await shot("coach-today");
    await press("All present");
    await shot("coach-ready-to-save");
    await press(/^Save: /, { exact: false });
    await page.waitForTimeout(2500);
  },
  week: async ({ go, shot }) => { await go("/week"); await shot("coach-week"); },
}),
]);

await as("admin", "jamie@example.com", {
  claimed: async ({ go, press, shot, page }) => { await go("/invoices"); await press("Claimed"); await page.waitForTimeout(900); await shot("payment-claimed", null, { height: 640, width: 1240 }); },
  packageRequest: async ({ go, shot }) => { await go("/packages"); await shot("package-request", null, { height: 350, width: 1280 }); },
  wages: async ({ go, press, page, shot }) => {
    await go("/wages");
    await page.locator('input[type="month"]').fill(day(-new Date(Date.now() + 288e5).getUTCDate()).slice(0, 7));
    await press("Calculate payroll");
    await page.waitForTimeout(2000);
    await press("Coach Aidan");
    await shot("coach-pay", null, { height: 560 });
    for (const n of [1, 2]) {
      await press("Mark paid", { nth: 0 });
      await press("Yes, it's paid");
      await page.waitForTimeout(1500 * n);
    }
  },
  accounting: async ({ go, shot }) => { await go("/accounting"); await shot("accounting", null, { height: 590 }); },
});

await as("app", "aidan@example.com", {
  pay: async ({ go, shot }) => { await go("/settings"); await shot("coach-pay-app"); },
});

console.log(failed ? `✗ ${failed} step(s) failed` : "✓ every picture taken");
process.exit(failed ? 1 : 0);
