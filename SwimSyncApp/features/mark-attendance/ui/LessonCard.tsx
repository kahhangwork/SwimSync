import React, { useEffect, useRef } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Icon } from "@/components/ui/Icon";
import { Tag } from "@/components/ui/Tag";
import { stripeFor } from "@/lib/classColours";
import type { WeekLesson } from "../types";
import { useLessonMarking, type SavedLesson } from "../domain/useLessonMarking";
import { useOpenMaps } from "../domain/useOpenMaps";
import { roleLine, tagOf, whenOf } from "../domain/todayView";
import { formatTime } from "../domain/scheduleFormat";
import { MarkingBody } from "./MarkingBody";

export function LessonCard(p: {
  lesson: WeekLesson;
  today: string;
  nowMins: number;
  laterLessons: number;
  refresh: number;
  locked: boolean;
  onSaved: (saved: SavedLesson) => void;
  onTouched: (touched: boolean) => void;
  onChild: (id: string) => void;
}) {
  const { lesson, today, nowMins, laterLessons, refresh, locked, onSaved, onTouched, onChild } = p;
  const openMaps = useOpenMaps();
  const marking = useLessonMarking({ classId: lesson.classId, date: lesson.date, laterLessons, onSaved });
  const { touched, saving, reload } = marking;
  const busy = useRef(false);
  busy.current = touched || saving;

  useEffect(() => {
    if (!busy.current) void reload();
  }, [refresh, lesson.classId, lesson.date]);

  useEffect(() => {
    onTouched(touched);
  }, [touched]);

  const tag = tagOf(lesson, today, nowMins);
  const now = tag?.label === "Now";
  const role = roleLine(lesson);
  const place = lesson.location !== "—";
  return (
    <View
      testID={`lesson-card-${lesson.classId}-${lesson.date}`}
      className={`mb-3 rounded-[12px] bg-surface p-4 ${now ? "border-2 border-primary" : "border border-border"}`}
    >
      <View className="flex-row items-start gap-3">
        <View className="w-1 self-stretch rounded-[2px]" style={{ backgroundColor: stripeFor(lesson.colour) }} />
        <View className="min-w-0 flex-1">
          <Text className="text-app-time font-semibold text-ink" style={{ fontVariant: ["tabular-nums"] }}>
            {whenOf(lesson, today)}
          </Text>
          <Text className="text-app-row font-semibold text-ink">{lesson.title}</Text>
          {role ? <Text className="text-app-sub text-ink-secondary">{role}</Text> : null}
          {place ? <Text className="text-app-sub text-ink-secondary">{lesson.location}</Text> : null}
        </View>
        <View className="items-end">
          {touched ? <Tag label="Not saved" tone="warning" className="self-end" /> : tag ? <Tag {...tag} className="self-end" /> : null}
          {place ? (
            <TouchableOpacity
              onPress={() => openMaps(lesson)}
              accessibilityRole="link"
              accessibilityLabel={`Directions to ${lesson.location}`}
              className="min-h-11 flex-row items-center gap-1.5"
            >
              <Icon name="pin" size={18} color="#1d4ed8" />
              <Text className="text-app-row font-semibold text-primary-hover">Map</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
      <MarkingBody
        marking={locked ? { ...marking, saving: true } : marking}
        lessonName={`${lesson.title}, ${formatTime(lesson.startTime)}`}
        laterLessons={laterLessons}
        sticky={now}
        onChild={onChild}
      />
    </View>
  );
}
