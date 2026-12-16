import tsParser from "@typescript-eslint/parser";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import reactHooks from "eslint-plugin-react-hooks";
import importPlugin from "eslint-plugin-import";
import { FILES, IGNORES, config } from "./base.mjs";

export default [
  { ignores: IGNORES },
  ...config(FILES, { tsParser, tsPlugin, reactHooks, importPlugin }),
];
