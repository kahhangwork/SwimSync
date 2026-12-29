import assert from "node:assert/strict";
import { test } from "node:test";
import { coverage } from "./coverage.mjs";

const first = { version: "v1.0.0", sha: "a".repeat(40) };
const next = { version: "v1.1.0", sha: "b".repeat(40) };
const latest = { version: "v1.1.1", sha: "c".repeat(40) };
const releases = [
  { ...latest, summary: "private", guides: "private", verified: { admin: "private" } },
  { ...next, notes: "Unavailable in this clone" },
  first,
];

test("first review includes the whole history without private records", () => {
  const result = coverage(null, releases);
  assert.equal(result.auditRequired, true);
  assert.deepEqual(result.target, latest);
  assert.deepEqual(result.pending, [first, next, latest]);
  assert.ok(!JSON.stringify(result).includes("private"));
});

test("a release with no local draft still needs review", () => {
  assert.deepEqual(coverage(first, releases).pending, [next, latest]);
  assert.deepEqual(coverage(next, releases).pending, [latest]);
  assert.deepEqual(coverage(latest, releases).pending, []);
  assert.equal(coverage(latest, releases).auditRequired, false);
});

test("unknown, moved or incomplete checkpoints and empty history fail closed", () => {
  for (const checkpoint of [{ ...first, sha: next.sha }, {}, { ...first, version: "v2.0.0" }]) {
    assert.throws(() => coverage(checkpoint, releases), /checkpoint/);
  }
  assert.throws(() => coverage(null, []), /history/);
});
