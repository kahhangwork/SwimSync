import assert from "node:assert/strict";
import { test } from "node:test";
import { menuFor, neighbours, sectionOf } from "../src/sections.mjs";

const link = (href) => ({ type: "link", href });
const group = (...hrefs) => ({ type: "group", entries: hrefs.map(link) });
const parents = group("/parent/pay/");
const coaches = group("/coach/your-pay/");
const money = group("/admin/money/coach-pay/");

test("a page belongs to the section its address starts with", () => {
  assert.equal(sectionOf("/parent/pay/"), "parent");
  assert.equal(sectionOf("/admin/"), "admin");
  assert.equal(sectionOf("/parents/"), undefined);
  assert.equal(sectionOf("/"), undefined);
});

test("a menu holds only its own section", () => {
  assert.deepEqual(menuFor([parents, coaches, money], "parent"), [parents]);
  assert.deepEqual(menuFor([parents, coaches, money], "admin"), [money]);
});

test("the next and previous links never leave the section", () => {
  const around = { prev: link("/parent/your-account/"), next: link("/coach/mark-attendance/") };
  assert.deepEqual(neighbours(around, "coach"), { prev: undefined, next: around.next });
  assert.deepEqual(neighbours(around, "parent"), { prev: around.prev, next: undefined });
  assert.deepEqual(neighbours({ prev: undefined, next: undefined }, "coach"), { prev: undefined, next: undefined });
});
