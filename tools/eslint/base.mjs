import swimsync from "./plugin.mjs";

export const IGNORES = [
  "**/node_modules/**",
  "**/database.types.ts",
  "SwimChapterApp/nativewind-env.d.ts",
  "SwimChapterAdmin/.next/**",
  "SwimChapterAdmin/next-env.d.ts",
  "SwimChapterApp/dist/**",
  "SwimChapterApp/.expo/**",
  "SwimChapterApp/web-build/**",
];

export const FILES = [
  "SwimChapterApp/**/*.{ts,tsx,js,jsx,mjs,cjs}",
  "SwimChapterAdmin/**/*.{ts,tsx,js,jsx,mjs,cjs}",
  "supabase/functions/**/*.{ts,tsx,js,jsx,mjs,cjs}",
  "supabase/tests/**/*.{ts,mjs,js}",
  ".claude/skills/run-ui-playwright/drivers/**/*.{mjs,js}",
  "scripts/**/*.{mjs,js}",
  "tools/eslint/*.{mjs,ts}",
];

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
