import {
  nowMinutesInSg,
  toMinutes,
  isNowInRange,
  hasEndedInSg,
  hasLessonEnded,
  greetingFor,
} from "./timeOfDay";

const LATE_UTC = new Date("2026-07-26T23:30:00Z");
const MIDDAY_SG = new Date("2026-07-26T04:00:00Z");
const MIDNIGHT_SG = new Date("2026-07-26T16:00:00Z");

describe("nowMinutesInSg", () => {
  it("reads an ICU that prints midnight as hour 24 as minute 0 of the day, not 1440", () => {
    const spy = jest.spyOn(Intl.DateTimeFormat.prototype, "formatToParts").mockReturnValue([
      { type: "hour", value: "24" },
      { type: "literal", value: ":" },
      { type: "minute", value: "05" },
    ]);
    try {
      expect(nowMinutesInSg(MIDNIGHT_SG)).toBe(5);
    } finally {
      spy.mockRestore();
    }
  });

  it("is 07:30 SGT for 23:30 UTC — the case the device clock got wrong", () => {
    expect(nowMinutesInSg(LATE_UTC)).toBe(7 * 60 + 30);
  });

  it("is midday for 04:00 UTC", () => {
    expect(nowMinutesInSg(MIDDAY_SG)).toBe(12 * 60);
  });

  it("normalises SGT midnight to 0, not 1440", () => {
    expect(nowMinutesInSg(MIDNIGHT_SG)).toBe(0);
  });

  describe.each(["UTC", "America/New_York", "Asia/Singapore", "Pacific/Auckland"])(
    "with the process in %s",
    (tz) => {
      const original = process.env.TZ;
      beforeAll(() => {
        process.env.TZ = tz;
      });
      afterAll(() => {
        process.env.TZ = original;
      });

      it("still reads 07:30 SGT for 23:30 UTC", () => {
        expect(nowMinutesInSg(LATE_UTC)).toBe(450);
      });

      it("still reads midday SGT for 04:00 UTC", () => {
        expect(nowMinutesInSg(MIDDAY_SG)).toBe(720);
      });
    }
  );
});

describe("toMinutes", () => {
  it("parses HH:MM", () => {
    expect(toMinutes("08:45")).toBe(525);
  });

  it("parses the HH:MM:SS Postgres hands back for a TIME column", () => {
    expect(toMinutes("09:30:00")).toBe(570);
  });

  it("handles midnight", () => {
    expect(toMinutes("00:00")).toBe(0);
  });
});

describe("isNowInRange", () => {
  it("is true inside the lesson", () => {
    expect(isNowInRange("08:45", "09:30", toMinutes("09:00"))).toBe(true);
  });

  it("is true exactly on the start and end minutes", () => {
    expect(isNowInRange("08:45", "09:30", toMinutes("08:45"))).toBe(true);
    expect(isNowInRange("08:45", "09:30", toMinutes("09:30"))).toBe(true);
  });

  it("is false before and after", () => {
    expect(isNowInRange("08:45", "09:30", toMinutes("08:44"))).toBe(false);
    expect(isNowInRange("08:45", "09:30", toMinutes("09:31"))).toBe(false);
  });
});

describe("hasEndedInSg", () => {
  it("is false while the lesson is still running", () => {
    expect(hasEndedInSg("09:30", toMinutes("09:29"))).toBe(false);
  });

  it("is false on the closing minute itself", () => {
    expect(hasEndedInSg("09:30", toMinutes("09:30"))).toBe(false);
  });

  it("is true once past the end", () => {
    expect(hasEndedInSg("09:30", toMinutes("09:31"))).toBe(true);
  });

  it("a morning class HAS ended when read at 07:30 SGT the next day", () => {
    expect(hasEndedInSg("06:00", nowMinutesInSg(LATE_UTC))).toBe(true);
    expect(hasEndedInSg("09:30", nowMinutesInSg(LATE_UTC))).toBe(false);
  });
});

describe("hasLessonEnded — the dated generalisation", () => {
  const TODAY = "2026-08-08";
  const MIDDAY = toMinutes("12:00");

  it("a PAST lesson has always ended, whatever the clock says", () => {
    expect(hasLessonEnded("2026-08-07", TODAY, "23:59", 0)).toBe(true);
    expect(hasLessonEnded("2026-07-01", TODAY, "09:00", MIDDAY)).toBe(true);
  });

  it("a FUTURE lesson never has — this is what stops a week view nagging", () => {
    expect(hasLessonEnded("2026-08-09", TODAY, "09:00", MIDDAY)).toBe(false);
    expect(hasLessonEnded("2026-08-09", TODAY, "00:01", MIDDAY)).toBe(false);
  });

  it("TODAY defers to the clock, exactly as hasEndedInSg does", () => {
    expect(hasLessonEnded(TODAY, TODAY, "11:59", MIDDAY)).toBe(true);
    expect(hasLessonEnded(TODAY, TODAY, "12:00", MIDDAY)).toBe(false);
    expect(hasLessonEnded(TODAY, TODAY, "12:01", MIDDAY)).toBe(false);
  });

  it("agrees with hasEndedInSg for every same-day case", () => {
    const ends = ["06:00", "09:30", "12:00", "17:15", "23:59"];
    const nows = [0, toMinutes("09:29"), MIDDAY, toMinutes("23:58"), 1439];
    for (const end of ends) {
      for (const now of nows) {
        expect(hasLessonEnded(TODAY, TODAY, end, now)).toBe(
          hasEndedInSg(end, now)
        );
      }
    }
  });

  it("reads no clock — the same inputs always give the same answer", () => {
    const a = hasLessonEnded("2026-08-09", TODAY, "09:00", MIDDAY);
    const b = hasLessonEnded("2026-08-09", TODAY, "09:00", MIDDAY);
    expect(a).toBe(b);
    expect(a).toBe(false);
  });
});

describe("greetingFor", () => {
  it("says morning before noon, afternoon before 18:00, evening after", () => {
    expect(greetingFor(toMinutes("00:00"))).toBe("Good morning");
    expect(greetingFor(toMinutes("11:59"))).toBe("Good morning");
    expect(greetingFor(toMinutes("12:00"))).toBe("Good afternoon");
    expect(greetingFor(toMinutes("17:59"))).toBe("Good afternoon");
    expect(greetingFor(toMinutes("18:00"))).toBe("Good evening");
    expect(greetingFor(toMinutes("23:59"))).toBe("Good evening");
  });

  it("reads the SINGAPORE hour — 14:06 UTC is 22:06 in Singapore, evening", () => {
    expect(greetingFor(nowMinutesInSg(new Date("2026-09-24T14:06:00Z")))).toBe("Good evening");
  });
});
