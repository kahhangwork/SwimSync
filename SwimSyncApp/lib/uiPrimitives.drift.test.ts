
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const DIR = join(__dirname, "..", "components", "ui");

function recordMaps(src: string): { name: string; body: string }[] {
  const out: { name: string; body: string }[] = [];
  const re = /const (\w+): Record<[^>]+> = \{([\s\S]*?)\n\};/g;
  for (let m = re.exec(src); m; m = re.exec(src)) out.push({ name: m[1], body: m[2] });
  return out;
}

function entries(body: string): [string, string][] {
  return body
    .split(/,\s*\n/)
    .map((e) => e.trim().replace(/,$/, ""))
    .filter(Boolean)
    .map((e) => {
      const i = e.indexOf(":");
      return [e.slice(0, i).trim(), e.slice(i + 1).trim()];
    });
}

const files = readdirSync(DIR).filter((f) => f.endsWith(".tsx"));
const maps = files.flatMap((f) =>
  recordMaps(readFileSync(join(DIR, f), "utf8")).map((m) => ({ file: f, ...m })),
);

describe("components/ui variant maps are whole literals", () => {
  it("found the maps (guards a silent zero-row pass)", () => {
    expect(maps.map((m) => `${m.file}:${m.name}`).sort()).toEqual(
      ["Button.tsx:BOX", "Button.tsx:DISABLED_BOX", "Button.tsx:LABEL", "NoteBox.tsx:NOTE_BOX", "NoteBox.tsx:NOTE_ICON", "NoteBox.tsx:NOTE_TITLE", "Tag.tsx:BOX", "Tag.tsx:TEXT"],
    );
  });

  it.each(maps.map((m) => [`${m.file}:${m.name}`, m.body] as const))(
    "%s — every map value is a whole literal",
    (_name, body) => {
      const es = entries(body);
      expect(es.length).toBeGreaterThanOrEqual(4);
      for (const [key, value] of es) {
        expect([key, value]).toEqual([key, expect.stringMatching(/^"[^"`$]*"$/)]);
      }
    },
  );
});
