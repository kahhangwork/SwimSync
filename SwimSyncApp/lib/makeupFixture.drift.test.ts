import { readFileSync } from "node:fs";
import { join } from "node:path";
import { familyOf } from "@/features/family/domain/family";
import { FINS, STROKE, TODAY, sampleFamily } from "@/features/family/testing/sampleFamily";
import { addDays } from "./scheduleWeek";

function upcomingMakeups(day: string, minutes: number) {
  const sql = readFileSync(join(__dirname, "../../.claude/skills/run-ui-playwright/drivers/fixtures-makeups.sql"), "utf8");
  const hosts = [...sql.matchAll(/'Makeup Host Saturday',\s*'saturday',\s*'(\d\d:\d\d)',\s*'(\d\d:\d\d)'/g)];
  expect(hosts).toHaveLength(1);
  const [, start_time, end_time] = hosts[0];
  const rows = sampleFamily();
  const host = { ...STROKE, start_time, end_time };
  rows.makeups = [{ student_id: "ben", session_date: TODAY, category_id: host.category_id, home_class_id: FINS.id, classes: host }];
  return familyOf(rows, day, minutes, "Parent", "legacy").upcoming.filter(
    l => l.kind === "makeup" && l.childId === "ben" && l.cls.id === host.id && l.date === TODAY
  );
}

it.each(Array.from({ length: 15 }, (_, i) => 45 + i))("shows the fixture make-up to the parent at 23:%i SGT", minute => {
  expect(upcomingMakeups(TODAY, 23 * 60 + minute)).toHaveLength(1);
});

it("removes the fixture make-up from upcoming lessons at midnight SGT", () => {
  expect(upcomingMakeups(addDays(TODAY, 1), 0)).toHaveLength(0);
});
