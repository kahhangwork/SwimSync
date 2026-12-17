import { spawnSync } from "node:child_process";

const USAGE = `Usage: scripts/prove.sh [--throws <text>] <control command> <sabotage command>
       scripts/prove.sh --self-test
The control must pass with at least one test run. The sabotage must fail on a named test's own assertion.
--throws <text>: also accept a named test that failed by throwing an error containing <text>.
Runners: pgTAP (supabase test db), Deno, vitest, jest. You restore whatever the sabotage changed.
Exit: 0 PROVEN · 1 NOT PROVEN · 2 bad usage`;

const BROKEN = [
  [/function plan\(integer\) does not exist/, "pgTAP is not installed in this database"],
  [/^Uncaught error from .* FAILED$|^.* \(uncaught error\)$/m, "a Deno test file failed to load"],
  [/● Test suite failed to run/, "a jest test file failed to load"],
  [/Failed Suites \d+/, "a vitest file or its setup failed before its tests"],
];

const SUMMARIES = {
  deno: /^(?:ok|FAILED) \| (\d+) passed(?: \([^)]*\))? \| (\d+) failed/gm,
  vitest: /^\s+Tests  (?:(\d+) failed(?: \| )?)?(?:(\d+) passed)?/gm,
  jest: /^Tests: +(?:(\d+) failed, )?(?:\d+ skipped, )?(?:\d+ todo, )?(?:(\d+) passed, )?\d+ total/gm,
  pgtap: /^Files=\d+, Tests=(\d+)/gm,
};

export function testsRun(out) {
  const found = {};
  for (const [runner, re] of Object.entries(SUMMARIES)) {
    for (const m of out.matchAll(re)) found[runner] = (found[runner] ?? 0) + Number(m[1] ?? 0) + Number(m[2] ?? 0);
  }
  return found;
}

const ASSERTS = /^(?:error: )?(?:AssertionError|TestingLibraryElementError|JestAssertionError)\b|^(?:error: )?(?:Error: )?(?:expect\(|Unable to find |Found multiple elements )/;

export function failuresOf(out) {
  const lines = out.split("\n");
  const fails = [];
  const reasonAfter = (i) => lines.slice(i + 1).find((l) => l.trim())?.trim() ?? "";
  let vitestNames = [];
  lines.forEach((line, i) => {
    const tap = /^# Failed test (\d+)(?:: "(.*)")?\s*$/.exec(line) ?? /^not ok (\d+)(?: - (.*))?$/.exec(line);
    if (tap) fails.push({ name: tap[2] || `test ${tap[1]}`, asserted: true, reason: "" });
    const deno = /^(.+) => \S+:\d+:\d+$/.exec(line);
    if (deno && lines[i + 1]?.startsWith("error: ")) fails.push({ name: deno[1], reason: lines[i + 1].trim() });
    const jest = /^ {2}● (.+)$/.exec(line);
    if (jest && jest[1] !== "Test suite failed to run") fails.push({ name: jest[1], reason: reasonAfter(i) });
    const vitest = /^ FAIL  \S+(?: \[[^\]]*\])? > (.+)$/.exec(line);
    if (vitest) vitestNames.push(vitest[1]);
    else if (vitestNames.length && line.trim()) {
      for (const name of vitestNames) fails.push({ name, reason: line.trim() });
      vitestNames = [];
    }
  });
  return fails.map((f) => ({ ...f, asserted: f.asserted ?? ASSERTS.test(f.reason) }));
}

const plain = (s) => s.replace(/\x1b\[[0-9;]*m/g, "").replace(/\r/g, "");

export function judge(control, sabotage, throws) {
  const no = (why) => ({ proven: false, why });
  const before = testsRun(control.out);
  const total = Object.values(before).reduce((a, b) => a + b, 0);
  if (control.status !== 0) return no(`the control failed (exit ${control.status}); it must pass before the sabotage means anything`);
  if (!total) return no("the control ran no test this script can see");
  if (sabotage.status === 0) return no("the sabotage passed; no test noticed it");
  const setup = BROKEN.find(([re]) => re.test(sabotage.out));
  if (setup) return no(`the sabotage is red from a setup error: ${setup[1]}`);
  const after = testsRun(sabotage.out);
  if (!Object.keys(after).length) return no("the sabotage printed no test summary, so no test judged it");
  if (!Object.keys(after).every((r) => r in before)) return no("the control and the sabotage used different test runners");
  const fails = failuresOf(sabotage.out);
  if (!fails.length) return no("the sabotage is red, but no test is named as failing");
  const good = fails.filter((f) => f.asserted || (throws && f.reason.includes(throws)));
  if (!good.length) {
    return no(`"${fails[0].name}" threw an error instead of failing an assertion: ${fails[0].reason}. If that error is the proof, pass --throws '<part of it>'`);
  }
  return { proven: true, names: [...new Set(good.map((f) => f.name))] };
}

const denoRed = (error) => `adds up ... FAILED (8ms)\nfine ... ok (25µs)\n\n ERRORS \n\nadds up => ./zz.test.ts:1:56\nerror: ${error}\n\n FAILURES \n\nadds up => ./zz.test.ts:1:56\n\nFAILED | 1 passed | 1 failed (10ms)\n`;
const jestRed = (error) => `FAIL lib/zz.test.ts\n  grp\n    ✕ adds up (1 ms)\n\n  ● grp › adds up\n\n    ${error}\n\n    > 1 | it('adds up',()=>{ expect(1).toBe(2); });\n\nTests:       1 failed, 1 passed, 2 total\n`;
const vitestRed = (error) => ` ❯ lib/zz.test.ts (2 tests | 1 failed) 3ms\n     × adds up 2ms\n\n⎯⎯⎯ Failed Tests 1 ⎯⎯⎯\n\n FAIL  lib/zz.test.ts > grp > adds up\n${error}\n\n      Tests  1 failed | 1 passed (2)\n`;
const OK = {
  deno: "fine ... ok (96µs)\n\nok | 1 passed | 0 failed (0ms)\n",
  jest: "PASS lib/zz.test.ts\n\nTests:       1 passed, 1 total\n",
  vitest: " Test Files  1 passed (1)\n      Tests  1 passed (1)\n",
  pgtap: "zz.test.sql .. ok\nAll tests successful.\nFiles=1, Tests=1,  0 wallclock secs\nResult: PASS\n",
};
const tapRed = '# Failed test 1: "adds up"\n#         have: 1\n#         want: 2\nFiles=1, Tests=2,  0 wallclock secs\nResult: FAIL\n';
const tapSetup = "ERROR:  function nope() does not exist\nDubious, test returned 3 (wstat 768, 0x300)\n  Parse errors: Bad plan.  You planned 2 tests but ran 1.\nFiles=1, Tests=1,  0 wallclock secs\nResult: FAIL\n";
const CASES = [
  ["deno assertion", OK.deno, denoRed("AssertionError: Values are not equal."), "adds up"],
  ["deno throw", OK.deno, denoRed("Error: missing env"), null],
  ["deno throw, allowed", OK.deno, denoRed("Error: missing env"), "adds up", "missing env"],
  ["deno load error", OK.deno, "Uncaught error from ./zz.test.ts FAILED\n\n./zz.test.ts (uncaught error)\nerror: (in promise) Error: missing env\n\nFAILED | 0 passed | 1 failed (0ms)\n", null],
  ["jest assertion", OK.jest, jestRed("expect(received).toBe(expected) // Object.is equality"), "grp › adds up"],
  ["jest missing element", OK.jest, jestRed("Unable to find an element with text: Save"), "grp › adds up"],
  ["jest beforeAll throw", OK.jest, jestRed("no env"), null],
  ["jest load error", OK.jest, "FAIL lib/zz.test.ts\n  ● Test suite failed to run\n\n    Cannot find module './x'\n\nTests:       0 total\n", null],
  ["vitest assertion", OK.vitest, vitestRed("AssertionError: expected 1 to be 2"), "grp > adds up"],
  ["vitest throw", OK.vitest, vitestRed("TypeError: x is not a function"), null],
  ["vitest load error", OK.vitest, "⎯⎯ Failed Suites 1 ⎯⎯\n\n FAIL  lib/zz.test.ts [ lib/zz.test.ts ]\nError: Failed to resolve import\n\n      Tests  no tests\n", null],
  ["pgtap assertion", OK.pgtap, tapRed, "adds up"],
  ["pgtap setup error", OK.pgtap, tapSetup, null],
  ["pgtap not installed", OK.pgtap, `${tapRed}ERROR:  function plan(integer) does not exist\n`, null],
  ["another runner", OK.deno, tapRed, null],
  ["no output", OK.deno, "bash: deno: command not found\n", null],
];

function selfTest() {
  const bad = [];
  for (const [label, control, sabotage, want, throws] of CASES) {
    const got = judge({ status: 0, out: control }, { status: 1, out: sabotage }, throws);
    if ((got.names?.join() ?? null) !== want) bad.push(`${label}: want ${want}, got ${JSON.stringify(got)}`);
  }
  const red = { status: 1, out: tapRed };
  if (judge(red, red).proven) bad.push("a red control was accepted");
  if (judge({ status: 0, out: OK.pgtap }, { status: 0, out: OK.pgtap }).proven) bad.push("a green sabotage was accepted");
  if (judge({ status: 0, out: "" }, red).proven) bad.push("a control that ran no test was accepted");
  return bad;
}

const bad = selfTest();
if (bad.length) {
  for (const b of bad) console.error(`✗ prove.sh self-test: ${b}`);
  process.exit(2);
}

const args = process.argv.slice(2);
if (args.length === 1 && args[0] === "--self-test") {
  console.log(`✓ prove.sh self-test: ${CASES.length + 3} case(s)`);
  process.exit(0);
}
let throws = null;
if (args[0] === "--throws") [, throws] = args.splice(0, 2);
if (args.length !== 2 || throws === "" || throws === undefined) {
  console.error(USAGE);
  process.exit(2);
}

function run(label, command) {
  console.log(`── ${label}: ${command}`);
  const done = spawnSync("bash", ["-o", "pipefail", "-c", `exec 2>&1\n${command}`], { encoding: "utf8", maxBuffer: 256 << 20, env: { ...process.env, NO_COLOR: "1" } });
  const out = plain(done.stdout ?? "");
  console.log(out.trimEnd().split("\n").slice(-15).map((l) => `   ${l}`).join("\n"));
  return { status: done.status ?? 1, out };
}

const control = run("control", args[0]);
const sabotage = control.status === 0 ? run("sabotage", args[1]) : { status: 1, out: "" };
const verdict = judge(control, sabotage, throws);
if (verdict.proven) {
  console.log(`PROVEN: the sabotage failed ${verdict.names.map((n) => `"${n}"`).join(", ")}`);
  process.exit(0);
}
console.log(`NOT PROVEN: ${verdict.why}`);
process.exit(1);
