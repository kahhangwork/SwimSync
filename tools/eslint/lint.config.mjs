import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import tsParser from "@typescript-eslint/parser";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import reactHooks from "eslint-plugin-react-hooks";
import { FILES, IGNORES } from "./base.mjs";

export const TYPED_APPS = ["SwimSyncApp", "SwimSyncAdmin"];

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
    plugins: { "react-hooks": reactHooks, "@typescript-eslint": tsPlugin },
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
    files: TYPED_APPS.map((app) => `${app}/**/*.{ts,tsx}`),
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: join(dirname(fileURLToPath(import.meta.url)), "../.."),
      },
    },
    rules: { "@typescript-eslint/no-floating-promises": ["error", { checkThenables: true }] },
  },
];
