import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import tsParser from "@typescript-eslint/parser";
import { Linter, RuleTester } from "eslint";
import { noSubtitleLiteral } from "./subtitle-literal.mjs";

const ADMIN = join(dirname(fileURLToPath(import.meta.url)), "../../SwimChapterAdmin");
const languageOptions = { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } };

RuleTester.describe = describe;
RuleTester.it = it;

const refused = (name, code) => ({ name, code, errors: [{ messageId: "literal" }] });

new RuleTester({ languageOptions }).run("no-subtitle-literal", noSubtitleLiteral, {
  invalid: [
    refused("PageHeader, quoted", 'const a = <PageHeader title="Parents" subtitle="Everyone who pays you." />;'),
    refused("MetricCard, quoted", 'const a = <MetricCard title="Students" value={3} subtitle="Children in a class" />;'),
    refused("Drawer, quoted", 'const a = <Drawer title="Edit" subtitle="Change the details below.">x</Drawer>;'),
    refused("a string in braces", 'const a = <PageHeader title="Parents" subtitle={"Everyone who pays you."} />;'),
    refused("a template with nothing in it", "const a = <PageHeader title=\"Parents\" subtitle={`Everyone who pays you.`} />;"),
  ],
  valid: [
    { name: "a template with a count", code: "const a = <PageHeader title=\"Parents\" subtitle={`${n} families`} />;" },
    { name: "a call", code: 'const a = <PageHeader title="Students" subtitle={formatActive(n)} />;' },
    { name: "a condition", code: 'const a = <Drawer title="Edit" subtitle={row ? statusLabel(row) : undefined} />;' },
    { name: "no subtitle", code: 'const a = <PageHeader title="Parents" />;' },
    { name: "a literal title", code: 'const a = <MetricCard title="Students" value={3} />;' },
    { name: "another component", code: 'const a = <Banner subtitle="Not one of the three" />;' },
    { name: "a member component", code: 'const a = <Ui.Drawer subtitle="Not one of the three" />;' },
  ],
});

it("no page in the admin passes a literal today", () => {
  const files = ["app", "components"].flatMap((dir) =>
    readdirSync(join(ADMIN, dir), { recursive: true }).filter((f) => f.endsWith(".tsx")).map((f) => join(ADMIN, dir, f)),
  );
  const linter = new Linter();
  const config = [{ files: ["**/*.tsx"], languageOptions, plugins: { x: { rules: { "no-subtitle-literal": noSubtitleLiteral } } }, rules: { "x/no-subtitle-literal": "error" } }];
  const hits = [];
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    for (const m of linter.verify(src, config, { filename: "page.tsx", allowInlineConfig: false })) hits.push(`${file}:${m.line} ${m.message}`);
  }
  assert.ok(files.length >= 50, `scanned only ${files.length} file(s) — the scan is broken`);
  assert.deepEqual(hits, []);
});
