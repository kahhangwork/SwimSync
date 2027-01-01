import { buildPayNowPayload, selectPayNowProxy } from "@/lib/paynow";
import type { PayNowKind, PayNowNumbers } from "../types";

export const NAME: Record<PayNowKind, string> = { uen: "UEN", mobile: "mobile number" };

export const testPayload = (kind: PayNowKind, value: string, school: string) =>
  buildPayNowPayload({ proxyType: kind, proxyValue: value, amount: 0.01, merchantName: school, reference: "TEST" });

export const usedOnBills = ({ inUse }: PayNowNumbers) =>
  selectPayNowProxy({ paynow_uen: inUse.uen, paynow_mobile: inUse.mobile })?.type ?? null;

const now = (numbers: PayNowNumbers) => {
  const used = usedOnBills(numbers);
  if (used) return `Bills use ${numbers.inUse[used]} until you confirm.`;
  if (numbers.picture) return "Until you confirm, the parent app shows the old QR picture and payment links show no PayNow.";
  return "Bills show no PayNow until you confirm.";
};

export function whileWaiting(kind: PayNowKind, numbers: PayNowNumbers): string {
  if (kind === "mobile" && numbers.inUse.uen) return "Bills use the UEN, so this mobile number is only a spare.";
  return now(numbers);
}

export function afterRemoving(kind: PayNowKind, numbers: PayNowNumbers): string {
  const left = usedOnBills({ ...numbers, inUse: { ...numbers.inUse, [kind]: null } });
  if (!left && numbers.picture) return "The parent app will show the old QR picture, and payment links will show no PayNow, until you add and check another number. Check that the picture is still right.";
  if (!left) return "Unpaid bills will show no PayNow until you add and check another number.";
  return usedOnBills(numbers) === kind ? `Unpaid bills will use your ${NAME[left]}, ${numbers.inUse[left]}, straight away.` : `Bills keep using your ${NAME[left]}.`;
}
