import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { newsFor, releases } from "../src/news.mjs";
import { SECTIONS, menuFor } from "../src/sections.mjs";

test("each release reaches only its readers, newest first, with a current guide", () => {
  for (const role of Object.keys(SECTIONS)) {
    const entries = newsFor(role);
    assert.ok(entries.length);
    assert.deepEqual(entries, releases.filter(item => item.role === role));
    assert.deepEqual(entries.map(item => item.date), entries.map(item => item.date).sort().reverse());
    for (const item of entries) {
      assert.match(item.guide, new RegExp("^/" + role + "/[a-z/-]+/$"));
      assert.ok(existsSync(new URL("../src/content/docs" + item.guide.slice(0, -1) + ".mdx", import.meta.url)));
    }
  }
  assert.ok(releases.every(item => Object.hasOwn(SECTIONS, item.role)));
  assert.equal(new Set(releases.map(item => [item.role, item.version, item.title].join("|"))).size, releases.length);
  assert.deepEqual(newsFor("unknown"), []);
});

test("admin news belongs only to the admin menu", () => {
  const entry = { type: "link", href: SECTIONS.admin.news };
  assert.equal(entry.href, "/admin/whats-new/");
  assert.deepEqual(menuFor([entry], "admin"), [entry]);
  assert.deepEqual(menuFor([entry], "parent"), []);
  assert.deepEqual(menuFor([entry], "coach"), []);
});
