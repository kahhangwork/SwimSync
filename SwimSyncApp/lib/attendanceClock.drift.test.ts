import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const APP = join(__dirname, "..");
const SKIP = new Set(["node_modules", "dist", "web-build"]);

function testFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name) || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) testFiles(p, out);
    else if (/\.test\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

const REACHES_THE_LOAD = /\buseAttendanceLoad\(|from\s+["']@\/app\/\(coach\)\/classes\/\[id\]\/attendance["']/;
const PINS_TODAY = /jest\.mock\(\s*["']@\/lib\/lessonDates["'][\s\S]{0,200}?todayInSg\s*:/;

const files = testFiles(APP);

describe("a jest test through useAttendanceLoad pins todayInSg (§7.313)", () => {
  it("scans the app's tests", () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it("every test that reaches the load mocks @/lib/lessonDates' todayInSg", () => {
    const reaching = files.filter((f) => REACHES_THE_LOAD.test(readFileSync(f, "utf8")));
    expect(reaching.length).toBeGreaterThanOrEqual(2);
    const unpinned = reaching.filter((f) => !PINS_TODAY.test(readFileSync(f, "utf8"))).map((f) => relative(APP, f));
    expect(unpinned).toEqual([]);
  });
});
