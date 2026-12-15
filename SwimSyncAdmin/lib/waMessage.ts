
import { normalizeSgPhone } from "./sgPhone";
import { dayMonthLabel } from "./invoiceTag";

export function toWaNumber(input: string | null | undefined): string | null {
  if (!input) return null;
  const bare = normalizeSgPhone(input);
  return /^\d{8}$/.test(bare) ? `65${bare}` : null;
}

export interface ReminderMessageOpts {
  businessName: string;
  studentNames: string[];
  billingMonth: string;
  amount: number;
  link: string;
  reference: string;
  dueDate: string;
  isOverdue: boolean;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function monthLabel(billingMonth: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(billingMonth);
  if (!m) return billingMonth;
  const month = MONTHS[Number(m[2]) - 1];
  return month ? `${month} ${m[1]}` : billingMonth;
}

export function buildReminderMessage(opts: ReminderMessageOpts): string {
  const children =
    opts.studentNames.length > 0 ? opts.studentNames.join(", ") : "your child";
  const due = opts.isOverdue
    ? `It was due on ${dayMonthLabel(opts.dueDate)}.`
    : `It is due by ${dayMonthLabel(opts.dueDate)}.`;
  return (
    `Hi! This is a payment reminder from ${opts.businessName}.\n\n` +
    `Invoice for ${children} — ${monthLabel(opts.billingMonth)}: ` +
    `$${opts.amount.toFixed(2)} (ref ${opts.reference}). ${due}\n\n` +
    `You can view the invoice and pay by PayNow here:\n${opts.link}\n\n` +
    `Thank you!`
  );
}

export interface PackageOfferMessageOpts {
  businessName: string;
  childrenNames: string[];
  packageName: string;
  lessons: number;
  price: number;
  reference: string;
  link: string;
}

export function buildPackageOfferMessage(opts: PackageOfferMessageOpts): string {
  const children =
    opts.childrenNames.length > 0 ? opts.childrenNames.join(", ") : "your child";
  return (
    `Hi! ${opts.businessName} has prepared your next swim package.\n\n` +
    `${opts.packageName} for ${children} — ${opts.lessons} lessons, ` +
    `$${opts.price.toFixed(2)} (ref ${opts.reference}).\n\n` +
    `Pay by PayNow here:\n${opts.link}\n\n` +
    `Thank you!`
  );
}

export function buildWaLink(waNumber: string, message: string): string {
  return `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
}
