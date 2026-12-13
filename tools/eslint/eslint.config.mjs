import tsParser from "@typescript-eslint/parser";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import reactHooks from "eslint-plugin-react-hooks";
import importPlugin from "eslint-plugin-import";
import { config } from "./base.mjs";

export default [
  { ignores: ["**/node_modules/**", "**/database.types.ts", "SwimSyncApp/dist/**", "SwimSyncApp/.expo/**", "SwimSyncApp/web-build/**"] },
  ...config(["SwimSyncApp/**/*.{ts,tsx,js,mjs,cjs}", ".claude/skills/run-ui-playwright/drivers/**/*.{mjs,js}", "scripts/**/*.{mjs,js}", "tools/eslint/*.mjs"], { tsParser, tsPlugin, reactHooks, importPlugin }),
];
