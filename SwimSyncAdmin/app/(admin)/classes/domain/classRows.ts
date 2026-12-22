export function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function shadowRateWarning(
  shadowRateFrom: string | null | undefined,
  startsOn: string
): "none" | "late" | null {
  if (shadowRateFrom === undefined) return null;
  if (!shadowRateFrom) return "none";
  if (shadowRateFrom <= startsOn) return null;
  return "late";
}
