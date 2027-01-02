import tsParser from "@typescript-eslint/parser";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import reactHooks from "eslint-plugin-react-hooks";
import importPlugin from "eslint-plugin-import";
import { config } from "../tools/eslint/base.mjs";

export default [
  { ignores: ["node_modules/**", ".next/**", "lib/database.types.ts", "next-env.d.ts"] },
  ...config(["**/*.{ts,tsx,js,mjs,cjs}"], { tsParser, tsPlugin, reactHooks, importPlugin }),
];
