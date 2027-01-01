import type { DayOfWeek } from "@/lib/lessonDates";
import type { SkillWithGrade } from "@/lib/skillProgress";

export type School = {
  id: string;
  name: string;
  active: boolean;
  phone: string | null;
  credit: number;
  missHours: number | "unread" | null;
  lastMissHours: number | "unread" | null;
  referral: { code: string; discount: boolean; onInvoices: boolean; off: string | null; rewards: number | null } | null;
};

export type ClassInfo = {
  id: string;
  title: string;
  schoolId: string;
  day: DayOfWeek;
  start: string;
  end: string;
  price: number;
  colour: string | null;
  categoryId: string | null;
  place: string | null;
  address: string | null;
  placeNote: string | null;
  coach: string;
};

export type Child = {
  id: string;
  name: string;
  fullName: string;
  schoolId: string;
  dob: string | null;
  active: boolean;
  hasHadLessonDay: boolean;
  classes: ClassInfo[];
  level: { label: string; note: string | null; skills: SkillWithGrade[]; done: number } | null;
};

export type Cost =
  | { from: "package"; packageId: string }
  | { from: "invoice"; price: number; month: string }
  | { from: "shared"; left: number; lessons: number; later: boolean; date: string; prices: number[] }
  | { from: "trial" }
  | { from: "ask" };

export type Lesson = {
  key: string;
  childId: string;
  child: string;
  cls: ClassInfo;
  date: string;
  start: string;
  end: string;
  kind: "class" | "makeup" | "extra" | "trial";
  cancelled: boolean;
  reason: string | null;
  notice: { id: string; bySchool: boolean } | null;
  started: boolean;
  over: boolean;
  price: number | null;
  cost: Cost | null;
};

export type PastLesson = {
  key: string;
  sessionId: string;
  childId: string;
  child: string;
  schoolId: string;
  title: string;
  colour: string | null;
  coach: string;
  date: string;
  start: string | null;
  status: string;
};

export type Pack = {
  id: string;
  schoolId: string;
  childId: string | null;
  child: string | null;
  categoryId: string | null;
  category: string | null;
  count: number;
  left: number;
  rate: number;
  total: number;
  startsOn: string | null;
  endsOn: string | null;
  reference: string | null;
  holidayDays: number;
  cancelDays: number;
  confirmedAt: string;
};

export type BillState = "due" | "lost" | "waiting" | "free";

export type Bill = {
  kind: "invoice" | "package";
  id: string;
  schoolId: string;
  state: BillState;
  claimedAt: string | null;
  amount: number;
  title: string;
  what: string;
  category: string | null;
  reference: string | null;
  due: string | null;
  overdue: boolean;
  offered: boolean;
  noEnd: boolean;
  discount: { off: number; from: number } | null;
};

export type InvoiceLine = { id: string; child: string; date: string; title: string; amount: number; status: string };

export type InvoiceDetail = {
  id: string;
  schoolId: string;
  title: string;
  what: string;
  reference: string | null;
  lines: InvoiceLine[];
  gross: number;
  packageApplied: number;
  referralDiscount: number;
  creditApplied: number;
  adjustment: number;
  net: number;
  paidOn: string | null;
  paid: boolean;
  claimed: boolean;
  creditsUsed: Credit[];
  corrections: Credit[];
};

export type Payment = {
  key: string;
  schoolId: string;
  title: string;
  what: string;
  amount: number;
  paidOn: string | null;
  cancelled: boolean;
  cancelledOn: string | null;
  reference: string | null;
  invoiceId: string | null;
  packageId: string | null;
};

export type Credit = {
  id: string;
  schoolId: string;
  child: string;
  amount: number;
  date: string | null;
  was: string;
  now: string;
  left: number;
};

export type Product = {
  id: string;
  schoolId: string;
  name: string;
  count: number;
  rate: number;
  weeks: number;
  noEnd: boolean;
  oneChild: boolean;
  category: string | null;
};

export type Claim = { id: string; name: string; status: string; createdAt: string };

export type Family = {
  refreshing?: boolean;
  holidaysUnavailable?: boolean;
  billing: "active" | "legacy" | "unavailable";
  parentId: string;
  parentCalled: string;
  today: string;
  schools: School[];
  children: Child[];
  upcoming: Lesson[];
  past: PastLesson[];
  pastCut: boolean;
  bills: Bill[];
  invoices: InvoiceDetail[];
  packs: Pack[];
  payments: Payment[];
  credits: Credit[];
  products: Product[];
  claims: Claim[];
};
