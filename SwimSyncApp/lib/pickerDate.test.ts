import { fromPickerDate, toPickerDate } from "./pickerDate";

const daysOf = (year: number) => {
  const days: string[] = [];
  for (let ms = Date.UTC(year, 0, 1); ms < Date.UTC(year + 1, 0, 1); ms += 86_400_000) {
    days.push(new Date(ms).toISOString().slice(0, 10));
  }
  return days;
};

describe("the phone's picker speaks in the phone's own time zone", () => {
  it.each([2012, 2019])("every day of %s comes back as the day it was", (year) => {
    const days = daysOf(year);
    expect(days.length).toBeGreaterThan(364);
    expect(days.map((d) => fromPickerDate(toPickerDate(d)!))).toEqual(days);
  });

  it("opens on that day by the phone's own calendar", () => {
    const shown = toPickerDate("2019-03-14")!;
    expect([shown.getFullYear(), shown.getMonth(), shown.getDate()]).toEqual([2019, 2, 14]);
  });

  it("any time of the day picked is still that day", () => {
    expect(fromPickerDate(new Date(2019, 2, 14, 0, 0))).toBe("2019-03-14");
    expect(fromPickerDate(new Date(2019, 2, 14, 23, 59))).toBe("2019-03-14");
  });

  it.each(["", "garbage", "14/03/2019", "2019-02-31", "2019-13-01"])("%p is no date", (bad) => {
    expect(toPickerDate(bad)).toBeNull();
  });
});
