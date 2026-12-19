import { createElement } from "react";
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { Table, Tbody, Td, Tr } from "./Table";

type Cell = { open: string; lines: { n: number; text: string }[] };

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return sources(full);
    return entry.endsWith(".tsx") && !entry.includes(".test.") ? [full] : [];
  });
}

function cellsOf(src: string): Cell[] {
  return [...src.matchAll(/<(Td|td)\b[\s\S]*?<\/\1>/g)].map((m) => {
    const first = src.slice(0, m.index).split("\n").length;
    return {
      open: m[0].slice(0, m[0].indexOf(">") + 1),
      lines: m[0].split("\n").map((text, i) => ({ n: first + i, text })),
    };
  });
}

const SMALL = /\btext-(label|body-secondary|xs|sm|\[)|\bfont-mono\b/;
const SMALL_BUTTON = /rounded-(control|card)\b.*\btext-label font-semibold/;
const LINE_BLOCK = /^\s*<div\b[^>]*>.*<\/div>$/;
const EVERY_ROW_HAS_TWO_LINES = ["app/(admin)/roles/ui/RoleGrid.tsx"];
const SECOND_LINE = /\bmt-0\.5\b|\bflex-col\b|className="block\b/;

function problems(src: string): string[] {
  const tables = [...src.matchAll(/<table\b[^>]*>/g)]
    .filter((m) => SMALL.test(m[0]))
    .map(() => "a <table> sets a small text size for its cells");
  return tables.concat(cellsOf(src).flatMap(({ open, lines }) => {
    const spans = open.includes("colSpan");
    const out = lines.flatMap(({ n, text }) => [
      ...(SMALL.test(text) && !SMALL_BUTTON.test(text)
        ? [`${n}: cell text is 14px Geist; 12px is for a Tag or a small Button`]
        : []),
      ...(SECOND_LINE.test(text) && !spans && !text.includes('role="alert"')
        ? [`${n}: a second line makes the row taller; use a column, CellInfo, FirstOfMany or ClippedText`]
        : []),
    ]);
    if (/text-ink-muted/.test(open) && !spans) out.push(`${lines[0].n}: cell text is Ink Secondary, which Td already sets`);
    if (!spans && lines.filter(({ text }) => LINE_BLOCK.test(text)).length > 1)
      out.push(`${lines[0].n}: stacked lines make the row taller; names go in NameStack`);
    return out;
  }));
}

describe("DESIGN.md, Tables (admin): one text size and one row height", () => {
  const files = ["app", "components"].flatMap((d) => sources(join(process.cwd(), d))).filter((f) => /<(Td|td)\b/.test(readFileSync(f, "utf8")));

  it("finds the tables", () => {
    expect(files.length).toBeGreaterThan(25);
  });

  it.each(files.map((f) => [relative(process.cwd(), f), f]))("%s", (_name, file) => {
    const found = problems(readFileSync(file, "utf8"));
    if (EVERY_ROW_HAS_TWO_LINES.includes(relative(process.cwd(), file))) expect(found).toHaveLength(1);
    else expect(found).toEqual([]);
  });

  it("every cell sets the one row height", () => {
    const { container } = render(
      createElement(Table, null, createElement(Tbody, null, createElement(Tr, null, createElement(Td, null, "a"))))
    );
    expect(container.querySelector("td")!.className).toContain("h-[3.4375rem]");
  });

  it("refuses small text, mono text, a second line and muted text", () => {
    expect(problems('<Td className="text-label">a</Td>')).toHaveLength(1);
    expect(problems('<Td><span className="font-mono">a</span></Td>')).toHaveLength(1);
    expect(problems('<Td>a<div className="mt-0.5">b</div></Td>')).toHaveLength(1);
    expect(problems('<Td className="text-ink-muted">a</Td>')).toHaveLength(1);
    expect(problems('<table className="w-full text-label"></table>')).toHaveLength(1);
    expect(problems("<Td>\n<div>a</div>\n<div>b</div>\n</Td>")).toHaveLength(1);
  });

  it("allows an error under the buttons, and a loading row", () => {
    expect(problems('<Td>a<div className="mt-0.5" role="alert">b</div></Td>')).toEqual([]);
    expect(problems('<Td className="text-center text-ink-muted" colSpan={4}>Loading…</Td>')).toEqual([]);
  });
});
