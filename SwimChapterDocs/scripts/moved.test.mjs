import assert from "node:assert/strict";
import test from "node:test";
import { MOVED } from "../src/moved.mjs";

const open = (address) => {
  const { hostname, pathname, search, hash } = new URL(address);
  let to = null;
  new Function("location", MOVED)({ hostname, pathname, search, hash, replace: (next) => (to = next) });
  return to;
};

test("the old guides address opens the same guide on the new one, without the query", () => {
  assert.equal(open("https://docs.swimsync.sg/admin/money/paynow/?a=1#b"), "https://docs.swimchapter.com/admin/money/paynow/");
  assert.equal(open("https://docs.swimsync.sg//example.com/"), "https://docs.swimchapter.com//example.com/");
});

test("no other address moves", () => {
  for (const address of ["https://docs.swimchapter.com/admin/", "http://localhost:4321/admin/"]) assert.equal(open(address), null);
});
