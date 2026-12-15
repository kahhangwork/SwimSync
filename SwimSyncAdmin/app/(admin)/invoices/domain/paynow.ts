export function payNowProxyWarning(
  field: "paynow_uen" | "paynow_mobile",
  value: string | null,
): string | null {
  const v = (value ?? "").trim();
  if (v === "") return null;
  if (field === "paynow_mobile" && !/^\d{8}$/.test(v)) {
    return "That mobile number isn't 8 digits, so a payment QR can't be built from it — parents will see no QR until it's fixed.";
  }
  return null;
}
