
import { assertEquals } from "jsr:@std/assert@1";
import {
  clampRunDay,
  dateInTimeZone,
  dayOfMonthInTimeZone,
  DEFAULT_INVOICE_RUN_DAY,
  earliestEnrolmentDate,
  expectedLessonDates,
  previousBillingMonth,
} from "../dates.ts";

Deno.test("previousBillingMonth: 1 Aug 00:30 SGT bills July, not June (the bug)", () => {
  const now = new Date("2026-07-31T16:30:00Z");
  assertEquals(previousBillingMonth(now, "Asia/Singapore"), "2026-07");
});

Deno.test("previousBillingMonth: mid-month sanity", () => {
  const now = new Date("2026-08-15T12:00:00Z");
  assertEquals(previousBillingMonth(now, "Asia/Singapore"), "2026-07");
});

Deno.test("previousBillingMonth: year rollover — 1 Jan 00:30 SGT bills previous Dec", () => {
  const now = new Date("2025-12-31T16:30:00Z");
  assertEquals(previousBillingMonth(now, "Asia/Singapore"), "2025-12");
});

Deno.test("previousBillingMonth: timezone seam — UTC differs from SGT at the boundary", () => {
  const now = new Date("2026-07-31T16:30:00Z");
  assertEquals(previousBillingMonth(now, "UTC"), "2026-06");
});

Deno.test("dateInTimeZone: resolves the SGT calendar date across the boundary", () => {
  const now = new Date("2026-07-31T16:30:00Z");
  assertEquals(dateInTimeZone(now, "Asia/Singapore"), "2026-08-01");
  assertEquals(dateInTimeZone(now, "UTC"), "2026-07-31");
});


Deno.test("clampRunDay: keeps sensible values, coerces numeric strings", () => {
  assertEquals(clampRunDay(7), 7);
  assertEquals(clampRunDay(1), 1);
  assertEquals(clampRunDay(28), 28);
  assertEquals(clampRunDay("12"), 12);
  assertEquals(clampRunDay(7.9), 7);
});

Deno.test("clampRunDay: 29-31 clamp to 28 — they would never fire in February", () => {
  assertEquals(clampRunDay(29), 28);
  assertEquals(clampRunDay(31), 28);
  assertEquals(clampRunDay(99), 28);
});

Deno.test("clampRunDay: junk or missing falls back to the default, never blocks", () => {
  assertEquals(clampRunDay(undefined), DEFAULT_INVOICE_RUN_DAY);
  assertEquals(clampRunDay(null), DEFAULT_INVOICE_RUN_DAY);
  assertEquals(clampRunDay("not-a-day"), DEFAULT_INVOICE_RUN_DAY);
  assertEquals(clampRunDay({}), DEFAULT_INVOICE_RUN_DAY);
  assertEquals(clampRunDay(""), DEFAULT_INVOICE_RUN_DAY);
  assertEquals(clampRunDay(0), DEFAULT_INVOICE_RUN_DAY);
  assertEquals(clampRunDay(-5), DEFAULT_INVOICE_RUN_DAY);
});

Deno.test("dayOfMonthInTimeZone: SGT day, not the UTC day, at the boundary", () => {
  const t = new Date("2026-07-31T17:30:00Z");
  assertEquals(dayOfMonthInTimeZone(t, "Asia/Singapore"), 1);
  assertEquals(dayOfMonthInTimeZone(t, "UTC"), 31);
});


Deno.test("earliestEnrolmentDate: an add at 07:00 SGT is THAT day, not the UTC day before (the bug)", () => {
  assertEquals(earliestEnrolmentDate(["2026-10-05T23:00:00+00:00"], "Asia/Singapore"), "2026-10-06");
});

Deno.test("earliestEnrolmentDate: 08:00 SGT and later agree with the UTC date", () => {
  assertEquals(earliestEnrolmentDate(["2026-10-06T00:00:00+00:00"], "Asia/Singapore"), "2026-10-06");
  assertEquals(earliestEnrolmentDate(["2026-09-22T04:00:00+00:00"], "Asia/Singapore"), "2026-09-22");
});

Deno.test("earliestEnrolmentDate: the EARLIEST wins, compared as SGT dates", () => {
  assertEquals(
    earliestEnrolmentDate(["2026-09-30T23:30:00+00:00", "2026-09-30T04:00:00+00:00"], "Asia/Singapore"),
    "2026-09-30",
  );
  assertEquals(earliestEnrolmentDate([], "Asia/Singapore"), undefined);
});

Deno.test("expectedLessonDates: every weekday lands on its own dates (December 2026)", () => {
  const december: Record<string, number[]> = {
    monday: [7, 14, 21, 28],
    tuesday: [1, 8, 15, 22, 29],
    wednesday: [2, 9, 16, 23, 30],
    thursday: [3, 10, 17, 24, 31],
    friday: [4, 11, 18, 25],
    saturday: [5, 12, 19, 26],
    sunday: [6, 13, 20, 27],
  };
  for (const [day, dates] of Object.entries(december)) {
    assertEquals(
      expectedLessonDates(day, "2026-12-01", "2026-12-31"),
      dates.map((d) => `2026-12-${String(d).padStart(2, "0")}`),
      day,
    );
  }
});

Deno.test("expectedLessonDates: an unknown weekday or a backwards range gives no dates", () => {
  assertEquals(expectedLessonDates("someday", "2026-12-01", "2026-12-31"), []);
  assertEquals(expectedLessonDates("monday", "2026-12-31", "2026-12-01"), []);
});
