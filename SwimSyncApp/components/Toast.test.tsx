const config = require("../tailwind.config.js");
import { TOAST_COLORS } from "./Toast";

const colors = config.theme.extend.colors;

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastOnWhite(hex: string): number {
  return (1 + 0.05) / (luminance(hex) + 0.05);
}

describe("Toast colours", () => {
  it("success is status.success.text", () => {
    expect(TOAST_COLORS.success).toBe(colors.status.success.text);
  });

  it("error is status.danger.text", () => {
    expect(TOAST_COLORS.error).toBe(colors.status.danger.text);
  });

  it("info is ink", () => {
    expect(TOAST_COLORS.info).toBe(colors.ink.DEFAULT);
  });

  it.each(["success", "error", "info"])("white on %s meets AA", (type) => {
    expect(contrastOnWhite(TOAST_COLORS[type])).toBeGreaterThanOrEqual(4.5);
  });
});
