import React from "react";
import { Text, View } from "react-native";
import { NoteBox } from "@/components/ui/NoteBox";
import type { WeekLesson } from "../types";
import { keyOf, pastNotice, shortDay, tagOf } from "../domain/todayView";
import { formatTime } from "../domain/scheduleFormat";
import { OPEN_PAST, type useToday } from "../domain/useToday";
import type { LessonSheets } from "../domain/useLessonSheets";
import { DoneRow } from "./DoneRow";
import { LessonCard } from "./LessonCard";
import { LessonRow } from "./LessonRow";

const Heading = ({ children }: { children: string }) => (
  <Text className="mb-2 mt-4 text-app-section font-semibold text-ink">{children}</Text>
);

export function TodayLessons(p: { t: ReturnType<typeof useToday>; sheets: LessonSheets }) {
  const { t, sheets } = p;
  const { view: v, today, nowMins } = t;
  const past = pastNotice(v.past);

  const card = (l: WeekLesson) => (
    <LessonCard
      key={keyOf(l)}
      lesson={l}
      today={today}
      nowMins={nowMins}
      laterLessons={t.laterFor(l).length}
      refresh={t.refresh}
      locked={t.isSaving(l)}
      onSaved={(saved) => t.onSaved(l, saved)}
      onTouched={(touched) => t.setTouched(keyOf(l), touched)}
      onChild={(id) => sheets.openChild(id, l)}
    />
  );
  const cardOrRow = (l: WeekLesson) =>
    t.isOpen(l) ? card(l) : <LessonRow key={keyOf(l)} lesson={l} today={today} onPress={() => t.open(l)} />;

  const open = [
    ...(past ? v.now.map(card) : []),
    past ? <NoteBox key="past" tone="danger" title={past.title} detail={past.detail} /> : null,
    ...v.past.map((l, i) => (i < OPEN_PAST ? card(l) : cardOrRow(l))),
    past && v.rest.length > 0 ? <Heading key="also">Also today</Heading> : null,
    ...v.rest.map(cardOrRow),
  ];

  return (
    <View>
      {!past && v.toMark.length === 0 && v.lessonCount > 0 ? (
        <NoteBox
          tone="success"
          title="All done for today"
          detail={v.next ? `Your next lesson is ${shortDay(v.next.date)}, ${formatTime(v.next.startTime)}.` : undefined}
        />
      ) : null}
      {open}
      {v.done.length > 0 ? <Heading>Done</Heading> : null}
      {v.done.map((l) => (
        <DoneRow key={keyOf(l)} lesson={l} today={today} onPress={() => sheets.openMarking(l)} />
      ))}
      {v.others.length > 0 ? <Heading>Nothing to mark</Heading> : null}
      {v.others.map((l) => (
        <LessonRow key={keyOf(l)} lesson={l} today={today} tag={tagOf(l, today, nowMins)} onPress={() => sheets.openLesson(l)} />
      ))}
    </View>
  );
}
