export const CLASS_STRIPES: Record<string, string> = {
  sky: "#0ea5e9",
  blue: "#2563eb",
  indigo: "#6366f1",
  violet: "#8b5cf6",
  fuchsia: "#d946ef",
  rose: "#f43f5e",
  orange: "#f97316",
  amber: "#f59e0b",
  lime: "#65a30d",
  emerald: "#059669",
  teal: "#0d9488",
  cyan: "#0891b2",
};

export const NO_STRIPE = "#9ca3af";

export function stripeFor(colour: string | null | undefined): string {
  return (colour && CLASS_STRIPES[colour]) || NO_STRIPE;
}

const DISCS: readonly (readonly [string, string])[] = [
  ["#dbeafe", "#1e3a8a"],
  ["#ffedd5", "#7c2d12"],
  ["#ede9fe", "#4c1d95"],
  ["#ccfbf1", "#134e4a"],
  ["#ffe4e6", "#881337"],
  ["#cffafe", "#164e63"],
];

export function discColours(name: string): { background: string; text: string } {
  const sum = Array.from(name).reduce((total, letter) => total + letter.codePointAt(0)!, 0);
  const [background, text] = DISCS[sum % DISCS.length];
  return { background, text };
}

export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");
}
