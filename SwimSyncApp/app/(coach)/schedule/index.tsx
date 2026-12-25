import { useCallback } from "react";
import { ActivityIndicator, SafeAreaView, ScrollView, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Button } from "@/components/ui/Button";
import { NoteBox } from "@/components/ui/NoteBox";
import { useToday } from "@/features/mark-attendance/domain/useToday";
import { useCoachName } from "@/features/mark-attendance/domain/useCoachName";
import { useLessonSheets } from "@/features/mark-attendance/domain/useLessonSheets";
import { longDay, todayLine } from "@/features/mark-attendance/domain/todayView";
import { DayOff } from "@/features/mark-attendance/ui/DayOff";
import { LaterLessonSaver } from "@/features/mark-attendance/ui/LaterLessonSaver";
import { LessonSheets } from "@/features/mark-attendance/ui/LessonSheets";
import { PresenceQuestions } from "@/features/mark-attendance/ui/PresenceQuestions";
import { TodayLessons } from "@/features/mark-attendance/ui/TodayLessons";
import { TruncatedNotice } from "@/features/mark-attendance/ui/TruncatedNotice";

export default function TodayScreen() {
  const t = useToday();
  const coach = useCoachName();
  const sheets = useLessonSheets();
  const { onFocus } = t;

  useFocusEffect(
    useCallback(() => {
      void onFocus();
    }, [onFocus])
  );

  const { view: v, queue } = t;
  const dayOff = t.ready && !t.failed && v.lessonCount === 0 && v.others.length === 0 && v.past.length === 0;

  return (
    <SafeAreaView className="flex-1 bg-ground">
      <ScrollView contentContainerClassName="pb-7" showsVerticalScrollIndicator={false}>
        {dayOff ? (
          <DayOff coach={coach} today={t.today} next={v.next} onWeek={() => router.push("/(coach)/week")} />
        ) : (
          <View className="px-5 pb-1 pt-6">
            <Text accessibilityRole="header" className="text-app-title font-semibold text-ink">{longDay(t.today)}</Text>
            {t.ready && !t.failed ? <Text className="text-app-sub text-ink-secondary">{todayLine(v)}</Text> : null}
          </View>
        )}
        <View className="px-5 pt-[18px]">
          {t.failed ? (
            <View className="mb-4">
              <NoteBox tone="warning" title="Your lessons could not be loaded" detail="Check your connection and try again." />
              <Button variant="secondary" label="Try again" onPress={t.onFocus} />
            </View>
          ) : null}
          <TruncatedNotice truncated={t.truncated} />
          {queue ? (
            <>
              <NoteBox tone="info" title={`Saving ${queue.steps.length} more ${queue.steps.length === 1 ? "lesson" : "lessons"}…`} />
              <LaterLessonSaver
                key={`${queue.steps[0].lesson.classId}:${queue.steps[0].lesson.date}`}
                lesson={queue.steps[0].lesson}
                mode={queue.steps[0].mode}
                isStarted={t.isStarted}
                onDone={t.onLaterDone}
              />
            </>
          ) : null}
          {t.problems.length > 0 ? (
            <NoteBox tone="danger" title={t.problems.length === 1 ? "1 lesson was not saved" : `${t.problems.length} lessons were not saved`}>
              {t.problems.map((line) => (
                <Text key={line} className="text-app-row text-ink">{line}</Text>
              ))}
              <Button variant="link" label="OK, got it" onPress={t.clearProblems} />
            </NoteBox>
          ) : null}
          {t.ready ? <PresenceQuestions refresh={t.refresh} /> : null}
          {!t.ready ? (
            <View className="items-center py-16">
              <ActivityIndicator size="large" color="#2563eb" />
            </View>
          ) : dayOff ? (
            <NoteBox tone="success" title="Everything is marked" detail="No lessons are waiting for you." />
          ) : t.failed && v.lessonCount === 0 && v.past.length === 0 ? null : (
            <TodayLessons t={t} sheets={sheets} />
          )}
        </View>
      </ScrollView>
      <LessonSheets sheets={sheets} today={t.today} onSaved={t.onFocus} />
    </SafeAreaView>
  );
}
