import { chromium } from "playwright-core";
import { tap, onTop, waitForAny, waitForNone, rowIn, inputHolding, inRowOf, pressByText, pressByTextMatch, visibleText } from "./lib.mjs";

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage();
let failed = 0;

function check(name, ok, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : ` — ${detail}`}`);
  if (!ok) failed++;
}

async function throws(fn) {
  try {
    await fn();
    return null;
  } catch (e) {
    return e.message;
  }
}

async function setup(html, script = "") {
  await page.setContent(`<body>${html}<script>
    window.hits = [];
    document.addEventListener("click", (e) => window.hits.push(e.target.id || e.target.tagName), true);
    ${script}
  </script></body>`);
}

const hits = () => page.evaluate(() => window.hits);

await setup(`<div id="a"><div>Save</div></div><div id="b"><div>Save</div></div>`);
let err = await throws(() => tap(page.getByText("Save"), "Save", { timeout: 800 }));
check("1. two visible matches: tap throws naming 2", /has 2 visible/.test(err ?? ""), err);
check("1. two visible matches: nothing pressed", (await hits()).length === 0, JSON.stringify(await hits()));

await setup(`<div aria-hidden="true"><div id="h"><div>Save</div></div></div>`);
err = await throws(() => tap(page.getByText("Save"), "Save", { timeout: 800 }));
check("2. only an aria-hidden copy: tap throws naming 0", /has 0 visible/.test(err ?? ""), err);
err = await throws(() => tap(page.getByText("Save"), "Save", { includeHidden: true, timeout: 800 }));
check("2. includeHidden presses the hidden copy", err === null && (await hits()).join() === "h", `${err} ${await hits()}`);

await setup(`<div aria-hidden="true"><div id="old"><div>Save</div></div></div><div id="front"><div>Save</div></div>`);
err = await throws(() => tap(page.getByText("Save"), "Save", { timeout: 800 }));
check("3. a hidden and a front copy: the front one is pressed", err === null && (await hits()).join() === "front", `${err} ${await hits()}`);

await setup(`<div inert><div id="old"><div>Save</div></div></div><div id="front"><div>Save</div></div>`);
err = await throws(() => tap(page.getByText("Save"), "Save", { timeout: 800 }));
check("3. an inert copy and a front copy: the front one is pressed", err === null && (await hits()).join() === "front", `${err} ${await hits()}`);
check("3. onTop leaves out the inert copy", (await onTop(page.getByText("Save")).count()) === 1, String(await onTop(page.getByText("Save")).count()));
await setup(`<div inert><div>Behind</div></div><div>Front</div>`);
check("3. visibleText leaves out an inert screen", (await visibleText(page)) === "Front", await visibleText(page));

await setup(`<a id="link" href="#x">Open</a><div id="pressable"><div id="leaf">Go</div></div>`);
await tap(page.getByText("Open"), "Open", { timeout: 800 });
await tap(page.getByText("Go"), "Go", { timeout: 800 });
check("4. a leaf <a> is pressed itself; a leaf in a Pressable presses its parent", (await hits()).join() === "link,pressable", JSON.stringify(await hits()));

await setup(`<div id="wrap"><button id="btn">Sign In</button></div><div id="wrap2"><div id="rb" role="button">Next</div></div>`);
await tap(page.getByRole("button", { name: "Sign In", exact: true }), "Sign In", { timeout: 800 });
await tap(page.getByText("Next"), "Next", { timeout: 800 });
check("4. a native button or a role=button text leaf is pressed itself, not its parent", (await hits()).join() === "btn,rb", JSON.stringify(await hits()));

await setup(`<div id="dis" aria-disabled="true"><div>Pay</div></div>`);
err = await throws(() => tap(page.getByText("Pay"), "Pay", { timeout: 800 }));
check("5. a control that never enables: tap throws 'disabled'", /disabled/.test(err ?? "") && (await hits()).length === 0, err);
await setup(
  `<div id="later" aria-disabled="true"><div>Pay</div></div>`,
  `setTimeout(() => document.getElementById("later").removeAttribute("aria-disabled"), 500);`
);
err = await throws(() => tap(page.getByText("Pay"), "Pay", { timeout: 3000 }));
check("5. a control that enables after 500 ms is pressed once", err === null && (await hits()).join() === "later", `${err} ${await hits()}`);

for (const [name, press] of [["pressByText", (o) => pressByText(page, "Pay", 0, o)], ["pressByTextMatch", (o) => pressByTextMatch(page, /^Pay$/, o)]]) {
  for (const html of [`<div id="dis" aria-disabled="true"><div>Pay</div></div>`, `<button id="dis" disabled><div>Pay</div></button>`]) {
    await setup(html);
    err = await throws(() => press({ timeout: 800 }));
    check(`5. ${name} throws 'disabled' and presses nothing: ${html}`, /disabled/.test(err ?? "") && (await hits()).length === 0, `${err} ${await hits()}`);
  }
  await setup(
    `<div id="later" aria-disabled="true"><div>Pay</div></div>`,
    `setTimeout(() => document.getElementById("later").removeAttribute("aria-disabled"), 500);`
  );
  err = await throws(() => press({ timeout: 3000 }));
  check(`5. ${name} waits for a control that enables after 500 ms, and presses once`, err === null && (await hits()).join() === "later", `${err} ${await hits()}`);
}
await setup(`<div id="on"><div>Pay</div></div>`);
check("5. pressByText still returns true for an enabled control", (await pressByText(page, "Pay")) === true && (await hits()).join() === "on", String(await hits()));
check("5. pressByText { optional } still returns false for a missing label", (await pressByText(page, "Gone", 0, { optional: true })) === false);

await setup(
  `<div id="cardA"><div>Edit</div></div>`,
  `setTimeout(() => document.body.insertAdjacentHTML("beforeend", '<div id="cardB"><div>Edit</div></div>'), 150);`
);
err = await throws(() => tap(page.getByText("Edit"), "Edit", { timeout: 1500 }));
check("6. a list still rendering: tap throws 2 and presses nothing", /has 2 visible/.test(err ?? "") && (await hits()).length === 0, `${err} ${await hits()}`);

await setup(`<div aria-hidden="true"><div>Loaded</div></div>`);
err = await throws(() => waitForAny(page.getByText("Loaded"), { timeout: 800 }));
check("7. waitForAny does not resolve on an aria-hidden copy", /nothing visible/.test(err ?? ""), err);
await setup(`<div>Loaded</div><div>Loaded</div>`);
err = await throws(() => waitForAny(page.getByText("Loaded"), { timeout: 800 }));
check("7. waitForAny resolves on visible matches", err === null, err);

await setup(`<div aria-hidden="true"><input id="old" placeholder="you@email.com"></div><input id="new" placeholder="you@email.com">`);
const front = onTop(page.getByPlaceholder("you@email.com"));
check("8. onTop keeps only the front copy", (await front.count()) === 1 && (await front.getAttribute("id")) === "new", String(await front.count()));
await setup(`<div aria-hidden="true"><input placeholder="you@email.com"></div>`);
check("8. onTop with every copy hidden finds nothing", (await onTop(page.getByPlaceholder("you@email.com")).count()) === 0);

const table = (id, rows) => `<table id="${id}">${rows.map((r) => `<tr><td>${r}</td></tr>`).join("")}</table>`;
await setup(table("t1", ["Ann", "Bob"]) + table("t2", ["Ann"]));
err = await throws(() => rowIn(page.locator("table"), "Ann", { timeout: 800 }));
check("8. rowIn refuses a scope matching 2", /scope matched 2/.test(err ?? ""), err);
err = await throws(() => rowIn(page.locator("#nope"), "Ann", { timeout: 800 }));
check("8. rowIn refuses a scope matching 0", /scope matched 0/.test(err ?? ""), err);
await setup(table("t1", ["Ann one", "Ann two"]));
err = await throws(() => rowIn(page.locator("#t1"), "Ann", { timeout: 800 }));
check("8. rowIn refuses 2 matching rows", /rows with 'Ann' 2/.test(err ?? ""), err);
await setup(table("t1", ["Ann", "Bob"]));
const row = await rowIn(page.locator("#t1"), "Bob", { timeout: 800 });
check("8. rowIn returns the one row", (await row.innerText()).trim() === "Bob");

await setup(`<div id="other">x</div>`);
err = await throws(() => waitForNone(page.getByText("Gone"), { scope: page.locator("#absent"), timeout: 800 }));
check("9. waitForNone refuses an empty scope", /never showed/.test(err ?? ""), err);
err = await throws(() => waitForNone(page.getByText("Gone")));
check("9. waitForNone refuses a missing scope", /scope is required/.test(err ?? ""), err);
await setup(
  `<div id="list"><div id="g">Gone</div><div>Stays</div></div>`,
  `setTimeout(() => document.getElementById("g").remove(), 300);`
);
err = await throws(() => waitForNone(page.getByText("Gone"), { scope: page.locator("#list"), timeout: 2000 }));
check("9. waitForNone resolves once the element leaves", err === null, err);
await setup(`<div id="list"><div>Stays</div></div><div aria-hidden="true"><div>Gone</div></div>`);
err = await throws(() => waitForNone(page.getByText("Gone"), { scope: page.locator("#list"), detached: true, timeout: 800 }));
check("9. waitForNone detached counts the hidden copy too", /1 still present/.test(err ?? ""), err);

await setup(
  `<ul><li><input id="i1" value="Old"></li><li><input id="i2"></li><li><input id="i3" value="Old"></li></ul>`,
  `document.getElementById("i1").value = "Renamed"; document.getElementById("i2").value = "Old"; document.getElementById("i3").value = "Other";`
);
let heldId = null;
err = await throws(async () => {
  heldId = await (await inputHolding(page.locator("ul"), "Old", { timeout: 800 })).getAttribute("id");
});
check("10. inputHolding reads .value, not the stale attribute", err === null && heldId === "i2", `${err} ${heldId}`);
err = await throws(() => inputHolding(page.locator("ul"), "Nobody", { timeout: 800 }));
check("10. inputHolding refuses no match", /0 inputs hold/.test(err ?? ""), err);

await setup(
  `<div aria-hidden="true"><div><div>Ann</div><div id="hA"><div>Present</div></div></div></div>` +
  `<div><div><div>Ann</div><div id="pA"><div>Present</div></div><div id="aA"><div>Absent</div></div></div>` +
  `<div><div>Bob</div><div id="pB"><div>Present</div></div><div id="aB"><div>Absent</div></div></div></div>` +
  `<div><div>Cat</div><div>Dan</div><div id="pX"><div>Present</div></div><div id="pY"><div>Present</div></div></div>`
);
err = await throws(async () => {
  await tap(inRowOf(page, "Bob", "Present"), "Bob Present", { timeout: 800 });
  await tap(inRowOf(page, "Ann", "Absent"), "Ann Absent", { timeout: 800 });
});
check("11. inRowOf presses the control in the named row, not the first or the hidden one", err === null && (await hits()).join() === "pB,aA", `${err} ${JSON.stringify(await hits())}`);
err = await throws(() => tap(inRowOf(page, "Cat", "Present"), "Cat Present", { timeout: 800 }));
check("11. inRowOf refuses a row holding two of the label", /has 2 visible/.test(err ?? ""), err);

await browser.close();
console.log(failed ? `✗ check-lib-press: ${failed} failed` : "✓ check-lib-press: all passed");
process.exit(failed ? 1 : 0);
