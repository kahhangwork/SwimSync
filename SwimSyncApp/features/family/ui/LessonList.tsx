import React from "react";
import { Text, View } from "react-native";
import type { Family, Lesson, PastLesson } from "../types";
import type { Sheets } from "../domain/useSheets";
import { monthName } from "../domain/format";
import { NextLessonRow, PastLessonRow } from "./LessonRows";
import { Card, SectionHead } from "./bits";

const OLDER = "Older lessons are not shown here. Ask the school if you need them.";

function byMonth<T extends { date: string }>(rows: readonly T[]): [string, T[]][] {
  const months = new Map<string, T[]>();
  for (const r of rows) {
    const ym = r.date.slice(0, 7);
    months.set(ym, [...(months.get(ym) ?? []), r]);
  }
  return [...months];
}

export function LessonList(p: { family: Family; past: boolean; who: string | null; sheets: Sheets }) {
  const { family, past, who, sheets } = p;
  const mine = <T extends { childId: string }>(rows: T[]) => rows.filter((l) => who === null || l.childId === who);
  const next = byMonth<Lesson>(past ? [] : mine(family.upcoming));
  const done = byMonth<PastLesson>(past ? mine(family.past) : []);
  const waiting = family.children.filter((c) => c.active && c.classes.length === 0 && (who === null || c.id === who));
  if (next.length === 0 && done.length === 0) {
    const inClass = family.children.filter((c) => c.classes.length > 0 && (who === null || c.id === who));
    const notStarted = inClass.length > 0 && !inClass.some((c) => c.hasHadLessonDay);
    const noPast = family.pastCut ? "No recent lessons" : inClass.length === 0 ? "No past lessons yet" : notStarted ? "No lessons have taken place yet" : "No lessons marked yet";
    return (
      <Card>
        <Text className="text-app-row font-semibold text-ink">{past ? noPast : family.past.length === 0 && waiting.length > 0 ? "No lessons yet" : "No lessons coming up"}</Text>
        <Text className="text-app-sub text-ink-secondary">
          {past
            ? family.pastCut
              ? OLDER
              : notStarted
              ? "They show here after the first one."
              : "They show here once the coach marks them."
            : waiting.length > 0
              ? `They show here once the school picks a class for ${waiting[0].name}.`
              : family.children.length === 0
                ? "They show here once you add a child."
                : "Nothing is planned in the next 4 weeks."}
        </Text>
      </Card>
    );
  }
  return (
    <>
      {next.map(([ym, rows], i) => (
        <View key={ym}>
          <SectionHead title={monthName(ym, family.today)} first={i === 0} afterCards />
          {rows.map((l) => (
            <NextLessonRow key={l.key} lesson={l} onPress={() => sheets.show({ kind: "lesson", key: l.key })} />
          ))}
        </View>
      ))}
      {done.map(([ym, rows], i) => (
        <View key={ym}>
          <SectionHead title={monthName(ym, family.today)} first={i === 0} afterCards />
          {rows.map((l) => (
            <PastLessonRow key={l.key} lesson={l} onPress={() => sheets.show({ kind: "past", key: l.key })} />
          ))}
        </View>
      ))}
      {past && family.pastCut ? (
        <Text className="mt-2 text-app-sub text-ink-secondary">{OLDER}</Text>
      ) : null}
    </>
  );
}
