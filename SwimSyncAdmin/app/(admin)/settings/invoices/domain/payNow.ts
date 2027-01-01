import { buildPayNowPayload, selectPayNowProxy } from "@/lib/paynow";
import type { PayNowKind, PayNowNumbers } from "../types";

export const NAME: Record<PayNowKind, string> = { uen: "UEN", mobile: "mobile number" };

export const testPayload = (kind: PayNowKind, value: string, school: string) =>
  buildPayNowPayload({ proxyType: kind, proxyValue: value, amount: 0.01, merchantName: school, reference: "TEST" });

export const usedOnBills = ({ inUse }: PayNowNumbers) =>
  selectPayNowProxy({ paynow_uen: inUse.uen, paynow_mobile: inUse.mobile })?.type ?? null;

export function whileWaiting(kind: PayNowKind, numbers: PayNowNumbers): string {
  if (kind === "mobile" && numbers.inUse.uen) return "Bills use the UEN, so this mobile number is only a spare.";
  const used = usedOnBills(numbers);
  return used ? `Bills use ${numbers.inUse[used]} until you confirm.` : "Bills show no PayNow until you confirm.";
}

export function afterRemoving(kind: PayNowKind, numbers: PayNowNumbers): string {
  const left = usedOnBills({ ...numbers, inUse: { ...numbers.inUse, [kind]: null } });
  if (!left) return "Unpaid bills will show no PayNow until you add and check another number.";
  return usedOnBills(numbers) === kind ? `Unpaid bills will use your ${NAME[left]}, ${numbers.inUse[left]}, straight away.` : `Bills keep using your ${NAME[left]}.`;
}
