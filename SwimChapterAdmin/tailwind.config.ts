import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "#2563eb",
          hover: "#1d4ed8",
        },
        ink: { DEFAULT: "#0a0a0a", secondary: "#525252", muted: "#6b6b6b" },
        ground: "#fafafa",
        surface: "#ffffff",
        border: { DEFAULT: "#e5e5e5", strong: "#d4d4d4" },
        divider: "#f0f0f0",
        selected: "#ededed",
        menu: { DEFAULT: "#0c2340", ink: "#c9d6ea", muted: "#9db2d0" },
        status: {
          neutral: { text: "#525252", bg: "#f5f5f5", border: "#e5e5e5" },
          info:    { text: "#1e40af", bg: "#eff6ff", border: "#bfdbfe" },
          warning: { text: "#92400e", bg: "#fffbeb", border: "#fde68a" },
          danger:  { text: "#b91c1c", bg: "#fef2f2", border: "#fecaca" },
          success: { text: "#166534", bg: "#f0fdf4", border: "#bbf7d0" },
        },
      },
      borderRadius: { tag: "4px", control: "6px", card: "8px" },
      fontSize: {
        display: ["1.5rem", { lineHeight: "1.8rem", letterSpacing: "-0.02em" }],
        headline: ["1rem", { lineHeight: "1.3rem" }],
        body: ["0.875rem", { lineHeight: "1.3125rem" }],
        "body-secondary": ["0.8125rem", { lineHeight: "1.178125rem" }],
        label: ["0.75rem", { lineHeight: "0.975rem" }],
      },
      fontFamily: {
        sans: ["var(--font-geist)", "Geist", "system-ui", "sans-serif"],
        geist: ["var(--font-geist)", "Geist", "system-ui", "sans-serif"],
      },
      boxShadow: { float: "0 8px 24px rgba(0, 0, 0, 0.08)" },
    },
  },
  plugins: [],
};

export default config;
