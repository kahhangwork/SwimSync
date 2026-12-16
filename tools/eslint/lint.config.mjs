import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import tsParser from "@typescript-eslint/parser";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import reactHooks from "eslint-plugin-react-hooks";
import { FILES, IGNORES } from "./base.mjs";
import promises from "./promises.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const FLOATING = "@typescript-eslint/no-floating-promises";

export const APPS = ["SwimSyncApp", "SwimSyncAdmin"];
export const PROJECTS = {
  functions: "supabase/functions",
  drivers: ".claude/skills/run-ui-playwright/drivers",
};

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
    plugins: { swimsync: promises, "react-hooks": reactHooks, "@typescript-eslint": tsPlugin },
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
    rules: { [FLOATING]: ["error", { checkThenables: true }], "swimsync/no-void-save": "error", "swimsync/no-swallowed-save": "error" },
  },
  ...Object.entries(PROJECTS).map(([name, dir]) => ({
    files: [`${dir}/**/*.{ts,mjs}`],
    languageOptions: { parserOptions: { project: [join(HERE, `tsconfig.${name}.json`)], disallowAutomaticSingleRunInference: true } },
    rules: { [FLOATING]: ["error", { checkThenables: true, ignoreVoid: false }], "swimsync/await-untyped-step": "error" },
  })),
];
