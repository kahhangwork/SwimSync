module.exports = {
  content: [
    "./app/**/*.{js,jsx,ts,tsx}",
    "./components/**/*.{js,jsx,ts,tsx}",
    "./features/**/*.{js,jsx,ts,tsx}",
  ],
  presets: [require("nativewind/preset")],
  darkMode: "class",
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
        display: ["24px", { lineHeight: "28.8px", letterSpacing: "-0.02em" }],
        headline: ["16px", { lineHeight: "20.8px" }],
        body: ["14px", { lineHeight: "21px" }],
        "body-secondary": ["13px", { lineHeight: "18.85px" }],
        label: ["12px", { lineHeight: "15.6px" }],
        "app-title": ["26px", { lineHeight: "30px", letterSpacing: "-0.025em" }],
        "app-time": ["20px", { lineHeight: "24px", letterSpacing: "-0.02em" }],
        "app-section": ["17px", { lineHeight: "22px", letterSpacing: "-0.01em" }],
        "app-row": ["15px", { lineHeight: "21.75px" }],
        "app-sub": ["14px", { lineHeight: "20px" }],
        "app-note": ["13px", { lineHeight: "17px" }],
      },
      fontFamily: {
        sans: ["Geist", "system-ui", "sans-serif"],
        geist: ["Geist", "system-ui", "sans-serif"],
      },
      boxShadow: { float: "0 8px 24px rgba(0, 0, 0, 0.08)" },
    },
  },
  plugins: [],
};
