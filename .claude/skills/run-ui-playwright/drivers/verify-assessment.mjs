// clock: pinnable

import { launch, loginAdmin, ADMIN, settles, untilText, rowIn } from "./lib.mjs";

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const STALE = "Assess Stale Child";
const FRESH = "Assess Fresh Child";
const SECOND = "Assess Second Level Child";
const UNLEVELLED = "Assess Unlevelled Child";
const WIDE = "Assess Wide Child";
const SECOND_FIRST_SKILL = "Assess Arms over water";

const gridRow = (page, name) => rowIn(page.locator("table").filter({ hasText: name }), name);
const gridRowText = async (page, name) => (await (await gridRow(page, name)).innerText()).replace(/\n/g, " ");

const { browser, ctx, page } = await launch({ headless: true });
await ctx.setViewportSize?.({ width: 390, height: 844 });
await page.setViewportSize({ width: 390, height: 844 });

try {
  await loginAdmin(page, "coach@swimsync.test", "password123");

  await page.goto(`${ADMIN}/assessment`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  let text = await page.evaluate(() => document.body.innerText);

  check("the Assessment index renders", /Assessment/i.test(text));
  check(
    "the index offers an 'Assessing since' round start",
    /Assessing since/i.test(text)
  );
  check(
    "the seed's active class is listed",
    /Saturday Beginners/i.test(text),
    text.slice(0, 200).replace(/\n/g, " | ")
  );

  check(
    "the class is NOT reported as fully assessed",
    !/\b(\d+) of \1 assessed/.test(text),
    text.match(/\d+ of \d+ assessed/)?.[0] ?? "(no count found)"
  );

  check(
    "children with no level are surfaced as needing one",
    /needs? a level/i.test(text),
    text.match(/\d+ (?:child needs|children need) a level/)?.[0] ?? "(not surfaced)"
  );

  await page.getByRole("link", { name: "Saturday Beginners", exact: true }).click();
  await settles(page, () => /\/assessment\/[^/?]+/.test(location.pathname) && document.querySelectorAll("tr").length > 1);
  text = await page.evaluate(() => document.body.innerText);

  check(
    "the round date is carried into the class URL",
    /[?&]since=\d{4}-\d{2}-\d{2}/.test(page.url()),
    page.url()
  );

  check("the grid renders both fixture levels",
    /Assess Water Confidence/.test(text) && /Assess Front Crawl/.test(text));

  check(
    "children are grouped under their own level, not one flat matrix",
    /Assess Water Confidence[\s\S]*Assess Stale Child/.test(text) &&
      /Assess Front Crawl[\s\S]*Assess Second Level Child/.test(text)
  );

  check("the 'No level set' group exists for the unlevelled child",
    /No level set/i.test(text) && text.includes(UNLEVELLED));

  const staleText = await gridRowText(page, STALE);

  check(
    "a child graded 90 days ago counts ZERO for this round",
    /\b0\/2\b/.test(staleText),
    staleText
  );
  check(
    "their stale grades still show, dated, rather than vanishing",
    /\d{1,2}\s+\w{3}/.test(staleText),
    staleText
  );

  check(
    "no promotion is offered off a PREVIOUS round's top grades",
    !/Move up/i.test(staleText),
    staleText
  );

  const freshText = await gridRowText(page, FRESH);
  check("a child graded today counts toward this round", /\b1\/2\b/.test(freshText), freshText);

  const unlevelledText = await gridRowText(page, UNLEVELLED);
  check(
    "an unlevelled child is NOT reported as assessed",
    /Needs a level/i.test(unlevelledText) && !/0\/0/.test(unlevelledText),
    unlevelledText
  );
  check(
    "an unlevelled child is never offered a promotion",
    !/Move up/i.test(unlevelledText),
    unlevelledText
  );

  const before = await gridRowText(page, SECOND);
  const secondCell = (await gridRow(page, SECOND)).locator(
    `xpath=./td[count(preceding-sibling::td) = count(ancestor::table//th[normalize-space()="${SECOND_FIRST_SKILL}"]/preceding-sibling::th)]//button`
  );
  await secondCell.click();
  await page.waitForTimeout(1200);
  const afterCycle = await gridRowText(page, SECOND);

  check(
    "clicking a cell records a grade (cycle)",
    before !== afterCycle && /\b1\/2\b/.test(afterCycle),
    `${before}  ->  ${afterCycle}`
  );

  await page.reload({ waitUntil: "networkidle" });
  await settles(page, () => /\b1\/2\b/.test(document.body.innerText));
  const afterReload = await gridRowText(page, SECOND);
  check(
    "the grade survived a reload — it really reached the database",
    /\b1\/2\b/.test(afterReload),
    afterReload
  );

  const paintSwatch = page
    .getByText("Paint:", { exact: true })
    .locator("..")
    .getByRole("button", { name: "Mastered", exact: true });
  const hasPaint = (await paintSwatch.count()) > 0;
  check("a paint toolbar is offered", hasPaint);

  if (hasPaint) {
    await paintSwatch.click();
    await page.waitForTimeout(400);
    const armedText = await page.evaluate(() => document.body.innerText);
    check(
      "the armed grade is announced loudly",
      /Painting/i.test(armedText),
      armedText.match(/Painting[^\n]*/)?.[0] ?? ""
    );

    const allBtn = (await gridRow(page, STALE)).getByRole("button", { name: /^All / });
    if ((await allBtn.count()) > 0) {
      const flushed = page.waitForResponse(
        (r) => r.url().includes("/rest/v1/student_skill_progress") && r.request().method() === "POST",
        { timeout: 30000 }
      ).catch(() => {});
      await allBtn.click();
      await flushed;
      await page.reload({ waitUntil: "networkidle" });
      const painted = await gridRowText(page, STALE);
      check(
        "painting a whole row persists every cell in one stroke",
        /\b2\/2\b/.test(painted),
        painted
      );
      check(
        "re-confirming an unchanged grade makes it count for this round",
        !/0\/2/.test(painted),
        painted
      );
      check(
        "a child mastered THIS round IS offered the next level",
        /Move up/i.test(painted),
        painted
      );
    } else {
      check("painting a whole row persists every cell in one stroke", false,
        "the 'All <grade>' button was not found");
    }

    await paintSwatch.click();
    const painting = () => page.evaluate(() => /Painting/i.test(document.body.innerText));
    const armedAgain = await settles(page, () => /Painting/i.test(document.body.innerText)).then(painting);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    check("Escape disarms paint mode", armedAgain && !(await painting()), `armed first: ${armedAgain}`);
  }

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  check(
    "the page does not scroll sideways at 390px",
    overflow <= 2,
    `horizontal overflow: ${overflow}px`
  );

  const wide = await page.locator("table").filter({ hasText: WIDE }).evaluate((table) => {
    const box = table.parentElement;
    const tableWidth = table.getBoundingClientRect().width;
    box.scrollLeft = box.scrollWidth;
    const last = table.querySelector("thead tr").lastElementChild.getBoundingClientRect();
    box.scrollLeft = 0;
    return { tableWidth: Math.round(tableWidth), lastRight: Math.round(last.right), screen: window.innerWidth };
  });
  check("PRECONDITION: a level with seven skills is wider than the phone", wide.tableWidth > wide.screen, JSON.stringify(wide));
  check("its last column can be scrolled into view, not cut off", wide.lastRight <= wide.screen + 1, JSON.stringify(wide));

  await page.screenshot({ path: "/tmp/assessment-grid-mobile.png", fullPage: true });
  console.log("screenshot: /tmp/assessment-grid-mobile.png");

  await page.goto(`${ADMIN}/students`, { waitUntil: "networkidle" });
  const studentsTable = page
    .locator("table")
    .filter({ has: page.getByRole("columnheader", { name: "Actions", exact: true }) });
  const actions = (await rowIn(studentsTable, STALE)).getByRole("button", { name: "Actions", exact: true });
  if ((await actions.count()) > 0) {
    await actions.click();
    await page.getByRole("dialog").getByRole("button", { name: "Swimming", exact: true }).click();
    await page.waitForTimeout(800);
    const drawer = await page.evaluate(() => document.body.innerText);
    check("the Students drawer offers 'Grade skills'", /Grade skills/i.test(drawer));

    await page.getByRole("button", { name: "Grade skills", exact: true }).click();
    await untilText(page, "Assess Float unaided");
    const modal = await page.evaluate(() => document.body.innerText);
    check(
      "the drawer's grading modal shows that child's skills",
      /Assess Float unaided/i.test(modal),
      modal.slice(0, 200).replace(/\n/g, " | ")
    );
    check(
      "the single-child modal offers no paint toolbar",
      !/Painting/i.test(modal) && !/^Paint:/m.test(modal)
    );
  } else {
    check("the Students drawer offers 'Grade skills'", false, "no Actions button found");
  }
} catch (err) {
  check("driver ran to completion", false, String(err));
} finally {
  const passed = results.filter((r) => r.pass).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  await browser.close();
  if (passed !== results.length) process.exitCode = 1;
}

process.exit();
