import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import tsParser from "@typescript-eslint/parser";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import reactHooks from "eslint-plugin-react-hooks";
import { FILES, IGNORES } from "./base.mjs";
import promises from "./promises.mjs";
import tests from "./tests.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const FLOATING = "@typescript-eslint/no-floating-promises";

export const APPS = ["SwimChapterApp", "SwimChapterAdmin"];
export const PROJECTS = {
  functions: "supabase/functions",
  drivers: ".claude/skills/run-ui-playwright/drivers",
};

export const DRIVER_RULES = ["no-absence-wait", "count-on-top", "placeholder-in-app", "wait-after-save", "no-sleep-after-load"];

export default [
  { ignores: IGNORES },
  {
    files: FILES,
    languageOptions: {
      parser: tsParser,
      ecmaVersion: "latest",
      sourceType: "module",
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    linterOptions: { reportUnusedDisableDirectives: "off" },
    plugins: { swimsync: promises, "swimsync-tests": tests, "react-hooks": reactHooks, "@typescript-eslint": tsPlugin },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
        },
      ],
    },
  },
  {
    files: APPS.map((app) => `${app}/**/*.{ts,tsx}`),
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: join(HERE, "../..") } },
    rules: { [FLOATING]: ["error", { checkThenables: true }], "swimsync/no-void-save": "error", "swimsync/no-swallowed-save": "error", "swimsync/no-late-answer": "error" },
  },
  {
    files: ["SwimChapterAdmin/app/**/dao/*.{ts,tsx}"],
    rules: { "swimsync/no-bare-fetch": "error" },
  },
  {
    files: ["SwimChapterAdmin/app/**/*.{ts,tsx}"],
    rules: { "swimsync/one-load-guard": "error" },
  },
  {
    files: ["SwimChapterAdmin/{app,components}/**/*.tsx"],
    rules: { "swimsync/no-subtitle-literal": "error" },
  },
  {
    files: ["SwimChapterAdmin/{app,components}/**/*.tsx", "SwimChapterApp/{app,components,features}/**/*.tsx"],
    ignores: ["**/*.{test,spec,fixture}.tsx", "**/{__tests__,__mocks__,test}/**"],
    rules: { "swimsync/no-inline-explanation": "error", "swimsync/no-nested-info-tip": "error" },
  },
  ...Object.entries(PROJECTS).map(([name, dir]) => ({
    files: [`${dir}/**/*.{ts,mjs}`],
    languageOptions: { parserOptions: { project: [join(HERE, `tsconfig.${name}.json`)], disallowAutomaticSingleRunInference: true } },
    rules: { [FLOATING]: ["error", { checkThenables: true, ignoreVoid: false }], "swimsync/await-untyped-step": "error" },
  })),
  {
    files: [`${PROJECTS.functions}/**/test/**/*.ts`, `${PROJECTS.functions}/**/*.test.ts`],
    rules: { "swimsync-tests/fixture-write-error": "error" },
  },
  {
    files: [`${PROJECTS.drivers}/**/*.mjs`],
    rules: Object.fromEntries(DRIVER_RULES.map((rule) => [`swimsync-tests/${rule}`, "error"])),
  },
];
