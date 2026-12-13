import swimsync from "./plugin.mjs";

export function config(files, { tsParser, tsPlugin, reactHooks, importPlugin }) {
  return [
    {
      files,
      languageOptions: {
        parser: tsParser,
        ecmaVersion: "latest",
        sourceType: "module",
        parserOptions: { ecmaFeatures: { jsx: true } },
      },
      linterOptions: { reportUnusedDisableDirectives: "off" },
      plugins: { swimsync, "react-hooks": reactHooks, import: importPlugin, "@typescript-eslint": tsPlugin },
      rules: { "swimsync/no-comments": "error" },
    },
  ];
}
