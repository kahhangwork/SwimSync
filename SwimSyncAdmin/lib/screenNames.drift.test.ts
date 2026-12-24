import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { NAV } from "./adminNav";

const ADMIN = join(__dirname, "..");
const DROPPED = /Makeups page|(?:return|returns|move|moves) to Unassigned|Generate Invoices|tenant default/;

const files = ["app", "components", "lib"].flatMap((dir) =>
  readdirSync(join(ADMIN, dir), { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => join(dir, f))
);

it("no message names a page or button the panel no longer has", () => {
  expect(files.length).toBeGreaterThan(300);
  expect(files.filter((f) => DROPPED.test(readFileSync(join(ADMIN, f), "utf8")))).toEqual([]);
});

it("the page names those messages use are in the menu", () => {
  const labels = NAV.map((item) => item.label);
  for (const name of ["Make-ups", "No class yet", "Monthly invoices", "Credit notes", "Classes"]) expect(labels).toContain(name);
});
