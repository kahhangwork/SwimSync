import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { choose, readRoutes, resolve, tableOf } from "./lib/drivers-for-change.mjs";
import { merge, passedIn, readVisits, routeOfVisit, writeVisits } from "./lib/driver-visits.mjs";
import { tokensOf } from "./lib/bundle-proof.mjs";
import { graphOf, listFiles, matches, routeOfFile } from "./lib/ui-routes.mjs";

const dir = mkdtempSync(join(tmpdir(), "dfc-test-"));
const put = (path, body) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), body);
};
try {
  put("SwimChapterAdmin/app/(admin)/layout.tsx", 'import { Nav } from "@/components/Nav";');
  put("SwimChapterAdmin/app/(admin)/one/page.tsx", 'import { A } from "./ui/A";\nimport type { T } from "./types";');
  put("SwimChapterAdmin/app/(admin)/one/types.ts", "export type T = 1;");
  put("SwimChapterAdmin/app/(admin)/one/ui/A.tsx", 'import { shared } from "@/lib/shared";\nfetch("/api/thing");');
  put("SwimChapterAdmin/app/(admin)/two/[id]/page.tsx", 'import { shared } from "@/lib/shared";');
  put("SwimChapterAdmin/app/api/thing/route.ts", "export const x = 1;");
  put("SwimChapterAdmin/components/Nav.tsx", "export const Nav = 1;");
  put("SwimChapterAdmin/lib/shared.ts", "export const shared = 1;");
  put("SwimChapterAdmin/lib/orphan.ts", "export const o = 1;");
  put("SwimChapterAdmin/app/globals.css", "");
  put("SwimChapterApp/app/(coach)/classes/[id]/attendance.tsx", "");
  put("SwimChapterApp/app/(parent)/home/index.tsx", "");
  execFileSync("mkdir", ["-p", join(dir, "SwimChapterApp")]);
  const graph = graphOf(dir, listFiles(dir, false));
  const table = readRoutes("app\troute\tdrivers\tnamed\nadmin\t/one\topens-one\tnames-one\nadmin\t/lessons\tnever\t-\napp\t/(coach)/classes/:param/attendance\tmark\t-\n");
  const known = new Set(["opens-one", "names-one", "mark"]);
  const ask = (...files) => resolve({ files, graph, table, known });
  const A = "SwimChapterAdmin/app/(admin)";

  assert.deepEqual(ask(`${A}/one/ui/A.tsx`).opens, ["opens-one"]);
  assert.deepEqual(ask(`${A}/one/ui/A.tsx`).names, ["names-one"]);
  assert.deepEqual(ask("SwimChapterAdmin/app/api/thing/route.ts").opens, ["opens-one"], "an API route reaches the page that calls it");
  const shared = ask("SwimChapterAdmin/lib/shared.ts");
  assert.deepEqual(shared.opens, ["opens-one"]);
  assert.match(shared.notes[0], /no driver visits \/two\/:param/, "a screen nobody visits is named even when another resolves");
  assert.deepEqual(ask("SwimChapterAdmin/components/Nav.tsx").opens, ["opens-one"], "a layout reaches every page below it");
  assert.deepEqual(ask("SwimChapterApp/app/(coach)/classes/[id]/attendance.tsx").opens, ["mark"]);
  assert.match(ask(`${A}/two/[id]/page.tsx`).refused[0], /no driver visits admin:\/two\/:param/);
  assert.match(ask("SwimChapterAdmin/lib/orphan.ts").refused[0], /no screen imports it/);
  assert.match(ask("SwimChapterAdmin/app/globals.css").refused[0], /not a module/);
  assert.match(ask("SwimChapterAdmin/package-lock.json").refused[0] ?? ask("SwimChapterAdmin/package-lock.json").notes[0], /not a module|deleted/);
  const quiet = ask(`${A}/one/types.ts`, `${A}/one/ui/A.test.tsx`, "SwimChapterAdmin/README.md", "supabase/migrations/1.sql");
  assert.deepEqual([quiet.opens, quiet.names, quiet.refused], [[], [], []], "types, tests, prose and SQL need no driver");
  assert.deepEqual(ask(".claude/skills/run-ui-playwright/drivers/verify-mark.mjs").opens, ["mark"]);

  assert.equal(routeOfFile("SwimChapterApp/app/(parent)/home/index.tsx").route, "/home");
  assert.equal(routeOfFile("SwimChapterAdmin/app/page.tsx").route, "/");
  assert.ok(matches("/lessons/:param/not-a-date", "/lessons/:param/:param"));
  assert.ok(!matches("/:param", "/one"));

  const tailed = resolve({ files: [`${A}/one/ui/A.tsx`, `${A}/two/[id]/page.tsx`], graph, known, table: [...table, { app: "admin", route: "/two/:param", opens: [], names: ["only-names-two"] }] });
  assert.deepEqual(tailed.opens, ["only-names-two", "opens-one"], "include a screen's only named driver");
  const without = (gone) => graphOf(dir, listFiles(dir, false).filter((f) => f !== gone));
  const api = "SwimChapterAdmin/app/api/thing/route.ts";
  assert.deepEqual(resolve({ files: [api], graph: without(api), table, known }).opens, ["opens-one"], "a deleted handler still reaches its caller");
  const layout = "SwimChapterAdmin/app/(admin)/layout.tsx";
  assert.deepEqual(resolve({ files: [layout], graph: without(layout), table, known }).opens, ["opens-one"], "a deleted layout still reaches its pages");
  const many = Array.from({ length: 16 }, (_, i) => `d${i}`);
  const choices = { opens: many, names: ["alias", "d0"], refused: ["missing page"] };
  assert.deepEqual(choose(choices), [...many, "alias"].sort(), "keep all mapped drivers even with gaps");
  assert.deepEqual(choose({ opens: ["a"], names: ["b"], refused: [] }), ["a", "b"]);
  assert.deepEqual(choose({ opens: [], names: [], refused: ["missing"] }), []);

  const seen = tableOf("app\troute\tdrivers\tnamed\n", "app\troute\tdrivers\tnamed\nadmin\t/two/:param\tpresses-there,deleted-driver\t-\n", new Set(["presses-there"]));
  assert.deepEqual(resolve({ files: [`${A}/two/[id]/page.tsx`], graph, known, table: seen }).opens, ["presses-there"], "a page a driver was SEEN on resolves, though its source names no URL");

  const pages = listFiles(dir, false).map(routeOfFile).filter((r) => r?.kind === "page");
  assert.deepEqual(routeOfVisit("admin\t/two/abc-123", pages), { app: "admin", route: "/two/:param", path: "/two/abc-123" });
  assert.deepEqual(routeOfVisit("admin\t/one/", pages), { app: "admin", route: "/one", path: "/one" });
  assert.equal(routeOfVisit("app\t/home", pages).route, "/home", "an expo URL has no (group) in it");
  assert.equal(routeOfVisit("admin\t/nowhere", pages).route, null);
  assert.equal(routeOfVisit("http://localhost:3000/one", pages), null, "a raw URL is not a visit: the app is named when it is recorded");
  assert.deepEqual([...passedIn("| a | PASS | 3 | 1 |\n| b | FAIL | — | 2 |\n| c | FAIL (check total: x) | 1 | 1 |\n")], ["a"]);

  const run = join(dir, "run");
  put("run/summary.md", "| driver | result |\n| one | PASS | 5 | 9 |\n| two | FAIL | — | 9 |\n| three | PASS | 1 | 1 |\n");
  put("run/shots-one/visits.txt", "admin\t/one\nadmin\t/two/9\n");
  put("run/shots-two/visits.txt", "admin\t/two/1\n");
  const old = readVisits("app\troute\tdrivers\tnamed\nadmin\t/one\tone,two,gone\t-\n");
  const got = merge({ old, runDir: run, known: new Set(["one", "two", "three"]), pages });
  assert.deepEqual(got.empty, ["three"], "a PASS that recorded nothing is reported, not read as visiting nothing");
  assert.equal(writeVisits(got.next), "app\troute\tdrivers\tnamed\nadmin\t/one\tone,two\t-\nadmin\t/two/:param\tone\t-\n", "a pass replaces a driver's rows; a fail keeps its old ones; a deleted driver drops");

  assert.deepEqual(tokensOf(['          <p className="mt-1">The coach is not paid for it.</p>']), ["The coach is not paid for it."]);
  assert.deepEqual(tokensOf(['import { somethingLong } from "./a long path";']), []);
  const drivers = ".claude/skills/run-ui-playwright/drivers";
  put(drivers + "/driver-routes.tsv", "app\troute\tdrivers\tnamed\nadmin\t/one\topens-one\t-\n");
  put(drivers + "/verify-opens-one.mjs", "");
  const env = {...process.env, SWIMSYNC_UNATTENDED: ""};
  for (const k of Object.keys(env)) if (k.startsWith("GIT_")) delete env[k];
  const git = (...args) => execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "user.name=test", "-c", "user.email=test", "-c", "commit.gpgsign=false", ...args], {cwd:dir, env});
  git("init", "-q");
  git("commit", "--allow-empty", "-qm", "base");
  const suggest = () => spawnSync(process.execPath, [fileURLToPath(new URL("./lib/drivers-for-change.mjs", import.meta.url)), "HEAD"], {cwd:dir, env, encoding:"utf8"});
  const result = suggest();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "opens-one\n");
  assert.match(result.stderr, /Coverage gap: .*no driver visits/);
  env.SWIMSYNC_UNATTENDED = "1";
  assert.equal(suggest().status, 1);
  env.SWIMSYNC_UNATTENDED = "";
  const both = ["SwimChapterAdmin", "SwimChapterApp"].map((now) => [join(dir, now), join(dir, now.replace("Chapter", "Sync"))]);
  const save = (name) => { git("add", "-A"); git("commit", "-qm", name); };
  both.forEach(([now, was]) => renameSync(now, was));
  save("old folders");
  writeFileSync(join(both[0][1], "app/(admin)/one/page.tsx"), "export const changed = 1;");
  save("a change in an old folder");
  both.forEach(([now, was]) => renameSync(was, now));
  save("the move");
  const past = spawnSync(process.execPath, [fileURLToPath(new URL("./lib/drivers-for-change.mjs", import.meta.url)), "--commit", "HEAD~1"], {cwd:dir, env, encoding:"utf8"});
  assert.equal(past.stdout, "opens-one\n", `a commit from before the move still picks its drivers: ${past.stderr}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log("✓ driver suggestions, coverage gaps, imports and visit map");
