import type { SettingsSpec } from "@/components/settings/useSettingsForm";
import { payNowProxyWarning } from "@/app/(admin)/invoices/domain/paynow";
import { addDays } from "@/lib/calendarLessons";
import { formatSgDate } from "@/lib/lessonDates";
import { blankToNull, normalizeSgPhone } from "@/lib/sgPhone";
import { loadInvoiceSettings, saveInvoiceSettings } from "../dao/invoiceSettings.repo";
import type { InvoiceSettings } from "../types";

const whole = (n: number | null, max: number): n is number => Number.isInteger(n) && n! >= 1 && n! <= max;
const days = (n: number | null) => `${n} ${n === 1 ? "day" : "days"}`;

function check({ invoice_run_day: runDay, invoice_payment_days: toPay }: InvoiceSettings): string | null {
  if (!whole(runDay, 28)) return "Enter the billing day as a whole number from 1 to 28.";
  if (!whole(toPay, 90)) return "Enter the days to pay as a whole number from 1 to 90.";
  return null;
}

const describe: { [K in keyof InvoiceSettings]: (value: InvoiceSettings[K]) => string } = {
  auto_invoice_enabled: (on) => (on ? "On" : "Off"),
  invoice_run_day: (day) => `Day ${day} of the month`,
  invoice_payment_days: days,
  paynow_uen: (uen) => uen || "None",
  paynow_mobile: (mobile) => mobile || "None",
};

export const invoiceSettings: SettingsSpec<InvoiceSettings> = {
  id: "invoices",
  area: "billing",
  labels: {
    auto_invoice_enabled: "Automatic billing",
    invoice_run_day: "Billing day",
    invoice_payment_days: "Days to pay",
    paynow_uen: "PayNow UEN",
    paynow_mobile: "PayNow mobile",
  },
  groups: [["auto_invoice_enabled"], ["invoice_run_day"], ["invoice_payment_days"], ["paynow_uen", "paynow_mobile"]],
  check,
  describe: (key, value) => describe[key](value),
  load: loadInvoiceSettings,
  save: saveInvoiceSettings,
};

export const readUen = (typed: string) => blankToNull(typed);
export const readMobile = (typed: string) => blankToNull(normalizeSgPhone(typed));
export const qrWarning = (mobile: string | null, uen: string | null) => (uen ? null : payNowProxyWarning("paynow_mobile", mobile));

export function invoiceExample(values: InvoiceSettings, today: string): string | null {
  if (check(values)) return null;
  const { invoice_run_day: runDay, invoice_payment_days: toPay } = values;
  const due = `An invoice created today is due by ${formatSgDate(addDays(today, toPay!), { day: "numeric", month: "short" })}.`;
  if (!values.auto_invoice_enabled) return `Invoices go out when you press Generate Invoices on Monthly invoices. ${due}`;
  return `Automatic billing never bills a month before day ${runDay} of the next one, and needs every lesson marked. Check Monthly invoices after that day. If the month is still open, press Generate Invoices there. ${due}`;
}
