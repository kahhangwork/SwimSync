import assert from "node:assert/strict";
import { test } from "node:test";
import { boldLabels, links, onScreen, pathOf, plain, problems, shownWords } from "./guides.mjs";

const page = (path, body) => ({ path, text: `---\ntitle: T\ndescription: D\n---\n${body}` });
const check = (body, screen = 'label="Send" <p>Can&apos;t{" "}\n  make it</p>') =>
  problems([page("/parent/a/", body), page("/parent/b/", "## Pay late\n")], () => plain(screen));

test("a bold name that a screen shows passes, however the code spells it", () => {
  assert.deepEqual(check("Press **Send**, then **Can’t make it**."), []);
});

test("a bold name no screen shows is refused, and so is part of a word", () => {
  assert.deepEqual(check("Press **Sent**."), ['/parent/a/ names "Sent", which no screen shows']);
  assert.equal(onScreen("end", "Send"), false);
});

test("each step of a bold path is checked", () => {
  assert.deepEqual(boldLabels("**Billing → Monthly invoices**"), ["Billing", "Monthly invoices"]);
});

test("a link must reach a guide, and its heading", () => {
  assert.deepEqual(check("[x](/parent/b/) [y](/parent/b/#pay-late)"), []);
  assert.deepEqual(check("[x](/parent/c/)"), ["/parent/a/ links to /parent/c/, which is not a guide"]);
  assert.deepEqual(check("[x](/parent/b/#gone)"), ["/parent/a/ links to /parent/b/#gone, but that heading is gone"]);
  assert.deepEqual(check("[x](../gone/) [y](https://app.swimchapter.com)"), ["/parent/a/ links to ../gone/, which must start with / or https:"]);
  assert.deepEqual(check("[x](#gone)"), ["/parent/a/ links to #gone, which must start with / or https:"]);
  assert.deepEqual(check('<LinkCard href="../gone/" />'), ["/parent/a/ links to ../gone/, which must start with / or https:"]);
  assert.deepEqual(check('[x](/parent/c/ "Title")'), ["/parent/a/ links to /parent/c/, which is not a guide"]);
  assert.deepEqual(check("[x]() [y]( /parent/c/ )"), ["/parent/a/ links to , which must start with / or https:", "/parent/a/ links to /parent/c/, which is not a guide"]);
  assert.deepEqual(check("Follow this link: read below."), []);
  assert.deepEqual(links('<LinkCard href="/parent/b/" />'), ["/parent/b/"]);
});

test("a guide without a description is refused", () => {
  assert.deepEqual(problems([{ path: "/parent/a/", text: "---\ntitle: T\n---\n" }], () => ""), ["/parent/a/ has no description"]);
});

test("paths and plain text", () => {
  assert.equal(pathOf("/d/admin/money/x.mdx", "/d"), "/admin/money/x/");
  assert.equal(pathOf("/d/index.mdx", "/d"), "/");
  assert.equal(plain("a &amp;\n  b"), "a & b");
});

test("only words a screen shows count, not names in the code", () => {
  const shown = shownWords('import { useState } from "react";\nconst sent = useState(1);\n<Button label="Pay now" />\n<p>I&rsquo;m not sure</p>\nconst t = `Hello`;');
  for (const label of ["Pay now", "I'm not sure", "Hello"]) assert.equal(onScreen(label, shown), true, label);
  for (const name of ["useState", "react", "sent", "const"]) assert.equal(onScreen(name, shown), false, name);
});
