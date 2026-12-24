import { useCallback, useState } from "react";
import { ActivityIndicator, SafeAreaView, ScrollView, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Button } from "@/components/ui/Button";
import { NoteBox } from "@/components/ui/NoteBox";
import { useCoachWeek } from "@/features/mark-attendance/domain/useCoachWeek";
import { useLessonSheets } from "@/features/mark-attendance/domain/useLessonSheets";
import { tagOf } from "@/features/mark-attendance/domain/todayView";
import { FindChildSheet } from "@/features/mark-attendance/ui/FindChildSheet";
import { LessonRow } from "@/features/mark-attendance/ui/LessonRow";
import { LessonSheets } from "@/features/mark-attendance/ui/LessonSheets";
import { TruncatedNotice } from "@/features/mark-attendance/ui/TruncatedNotice";
import { WeekHeader } from "@/features/mark-attendance/ui/WeekHeader";

export default function WeekScreen() {
  const w = useCoachWeek();
  const sheets = useLessonSheets();
  const [finding, setFinding] = useState(false);
  const { onFocus } = w;

  useFocusEffect(
    useCallback(() => {
      void onFocus();
    }, [onFocus])
  );

  return (
    <SafeAreaView className="flex-1 bg-ground">
      <ScrollView contentContainerClassName="pb-7" showsVerticalScrollIndicator={false}>
        <WeekHeader w={w} onFind={() => setFinding(true)} />
        <View className="px-5 pt-[18px]">
          {w.failed ? (
            <>
              <NoteBox tone="warning" title="Your lessons could not be loaded" detail="Check your connection and try again." />
              <Button variant="secondary" label="Try again" onPress={w.onFocus} />
            </>
          ) : !w.ready || (w.loading && w.lessons.length === 0) ? (
            <View className="items-center py-16">
              <ActivityIndicator size="large" color="#2563eb" />
            </View>
          ) : (
            <>
              <TruncatedNotice truncated={w.truncated} />
              {w.notLoaded.map((what) => (
                <Text key={what} className="mb-2 text-app-sub text-status-warning-text">
                  {what} could not be loaded. Open this page again to retry.
                </Text>
              ))}
              {w.lessons.map((l) => (
                <LessonRow
                  key={`${l.classId}:${l.date}`}
                  lesson={l}
                  today={w.today}
                  withDate={false}
                  tag={tagOf(l, w.today, w.nowMins)}
                  showTold
                  onPress={() => sheets.openLesson(l)}
                />
              ))}
              {w.lessons.length === 0 ? (
                <View className="rounded-[12px] border border-border bg-surface p-4">
                  <Text className="text-app-row font-semibold text-ink">{w.holiday ?? "No lessons"}</Text>
                  <Text className="text-app-sub text-ink-secondary">
                    {w.holiday ? "Public holiday, no lessons." : "Nothing on this day."}
                  </Text>
                </View>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>
      {finding ? <FindChildSheet failed={w.failed} people={w.children} onChild={(id) => sheets.openChild(id)} onClose={() => setFinding(false)} /> : null}
      <LessonSheets sheets={sheets} today={w.today} onSaved={w.onFocus} />
    </SafeAreaView>
  );
}
