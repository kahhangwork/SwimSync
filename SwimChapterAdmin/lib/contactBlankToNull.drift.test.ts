import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(__dirname, "..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "node_modules" ? [] : sources(p);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith(".d.ts") ? [p] : [];
  });
}

const files = [join(ROOT, "app"), join(ROOT, "components")]
  .flatMap(sources)
  .filter((f) => !/(^|\/)dao\//.test(relative(ROOT, f)));

const FIELD =
  /\b(provisional_contact_(?:name|phone|email)|p_contact_(?:name|phone|email)|p_phone|p_email)\s*:\s*([^,\n}]+)/g;

const NORMALISED = (v: string) => /^blankToNull\(/.test(v) || /\.trim\(\)\s*\|\|\s*null$/.test(v);

const writes = files.flatMap((f) =>
  [...readFileSync(f, "utf8").matchAll(FIELD)].map((m) => ({
    where: relative(ROOT, f),
    field: m[1],
    value: m[2].trim(),
  }))
);

describe("every contact field the admin writes goes through blank→NULL", () => {
  it("finds the contact writes at all", () => {
    expect(writes.filter((w) => w.value.startsWith("blankToNull(")).length).toBeGreaterThanOrEqual(3);
  });

  it("no contact field is written raw or as a bare .trim()", () => {
    const bad = writes
      .filter((w) => !NORMALISED(w.value))
      .map((w) => `${w.where}: ${w.field}: ${w.value}`);
    expect(bad).toEqual([]);
  });

  it("set_parent_contact's phone is passed through blankToNull", () => {
    const calls = files.flatMap((f) =>
      [...readFileSync(f, "utf8").matchAll(/\bsetParentContact\(([^;]*?)\);/g)].map((m) => ({
        where: relative(ROOT, f),
        args: m[1],
      }))
    );
    expect(calls.length).toBeGreaterThanOrEqual(1);
    const bad = calls.filter((c) => !/,\s*blankToNull\([^,]*(?:,\s*previous)?\)\s*$/.test(c.args)).map((c) => `${c.where}: ${c.args}`);
    expect(bad).toEqual([]);
  });
});
