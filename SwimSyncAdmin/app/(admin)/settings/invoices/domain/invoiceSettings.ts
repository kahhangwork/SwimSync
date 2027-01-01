import type { SettingsSpec } from "@/components/settings/useSettingsForm";
import { addDays } from "@/lib/calendarLessons";
import { formatSgDate } from "@/lib/lessonDates";
import { loadInvoiceSettings, saveInvoiceSettings } from "../dao/invoiceSettings.repo";
import type { InvoiceSettings } from "../types";

const whole = (n: number | null, max: number): n is number => Number.isInteger(n) && n! >= 1 && n! <= max;
const days = (n: number | null) => `${n} ${n === 1 ? "day" : "days"}`;

function check({ invoice_payment_days: toPay }: InvoiceSettings): string | null {
  if (!whole(toPay, 90)) return "Enter the days to pay as a whole number from 1 to 90.";
  return null;
}

const describe: { [K in keyof InvoiceSettings]: (value: InvoiceSettings[K]) => string } = {
  auto_invoice_enabled: (on) => (on ? "On" : "Off"),
  invoice_run_day: (day) => `Day ${day} of the month`,
  invoice_payment_days: days,
};

export const invoiceSettings: SettingsSpec<InvoiceSettings> = {
  id: "invoices",
  area: "billing",
  labels: {
    auto_invoice_enabled: "Automatic billing",
    invoice_run_day: "Billing day",
    invoice_payment_days: "Days to pay",
  },
  groups: [["invoice_payment_days"]],
  check,
  describe: (key, value) => describe[key](value),
  load: loadInvoiceSettings,
  save: saveInvoiceSettings,
};

export function invoiceExample(values: InvoiceSettings, today: string): string | null {
  if (check(values)) return null;
  const due = `An invoice created today is due by ${formatSgDate(addDays(today, values.invoice_payment_days!), { day: "numeric", month: "short" })}.`;
  return `Invoices are made when you press Generate invoices on Monthly invoices. ${due}`;
}
