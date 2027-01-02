import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

function code(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*\/\//.test(l))
    .filter((l) => !/^import \{[^}]*\} from "vitest";$/.test(l))
    .map((l) => l.replace(/\s+$/, ""))
    .join("\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

function cut(src: string, from: string, to: string | null): string {
  const i = src.indexOf(from);
  expect(i).toBeGreaterThanOrEqual(0);
  if (to === null) return src.slice(0, i);
  const j = src.indexOf(to, i);
  expect(j).toBeGreaterThan(i);
  return src.slice(0, i) + src.slice(j + to.length);
}

function swap(src: string, from: string | RegExp, to: string): string {
  const out = src.replace(from, to);
  expect(out).not.toBe(src);
  return out;
}

describe("twinIdentity: designTokens.drift.test.ts", () => {
  it("twinIdentity: designTokens drift tests are identical but for the documented differences", () => {
    const CONFIG = "const config = CONFIG;";
    const SCAN = "const SCAN = SCAN_DIRS;";
    let app = code(read("SwimChapterApp/lib/designTokens.drift.test.ts"));
    app = swap(app, 'const config = require("../tailwind.config.js");', CONFIG);
    app = swap(app, /^const SCAN = \[[^\]]*\];$/m, SCAN);
    let admin = code(read("SwimChapterAdmin/lib/designTokens.drift.test.ts"));
    admin = swap(admin, 'import config from "../tailwind.config";', CONFIG);
    admin = swap(admin, /^const SCAN = \[[^\]]*\];$/m, SCAN);
    admin = swap(
      admin,
      [
        "      const rem = ext.fontSize[name]?.[0] as string | undefined;",
        '      const asPx = rem?.endsWith("rem") ? `${parseFloat(rem) * 16}px` : rem;',
        "      expect([name, asPx]).toEqual([name, px]);",
      ].join("\n"),
      "      expect([name, ext.fontSize[name]?.[0]]).toEqual([name, px]);",
    );
    admin = code(cut(admin, 'describe("admin root font never scales below 14px"', null));
    expect(app).toBe(admin);
  });
});

describe("twinIdentity: invoiceTag.ts", () => {
  const app = code(read("SwimChapterApp/lib/invoiceTag.ts"));
  const admin = code(read("SwimChapterAdmin/lib/invoiceTag.ts"));

  it("twinIdentity: invoiceTag copies are identical but for the app-only dueLine", () => {
    const appWithoutDueLine = code(cut(app + "\n", "export function dueLine(", "\n}\n"));
    expect(appWithoutDueLine).toBe(admin);
  });

  it("twinIdentity: invoiceTag reads no clock in either copy", () => {
    const CLOCK = /new Date\(\s*\)|Date\.now\(|todayInSg|nowMinutesInSg|performance\.now/;
    expect(app).not.toMatch(CLOCK);
    expect(admin).not.toMatch(CLOCK);
  });
});

describe("twinIdentity: lessonDates.test.ts", () => {
  it("twinIdentity: lessonDates test copies are identical but for the vitest import", () => {
    const app = code(read("SwimChapterApp/lib/lessonDates.test.ts"));
    const admin = code(read("SwimChapterAdmin/lib/lessonDates.test.ts"));
    expect(app.length).toBeGreaterThan(1000);
    expect(app).toBe(admin);
  });
});
