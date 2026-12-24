import React, { useEffect, useState } from "react";
import { SafeAreaView, ScrollView, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { exitHrefOf } from "@/features/mark-attendance/domain/exitHref";
import { isShowingDate, roleView } from "@/features/mark-attendance/domain/screenState";
import { useLessonMarking } from "@/features/mark-attendance/domain/useLessonMarking";
import AttendanceLoading from "@/features/mark-attendance/ui/AttendanceLoading";
import BlockedLesson from "@/features/mark-attendance/ui/BlockedLesson";
import AttendanceHeader from "@/features/mark-attendance/ui/AttendanceHeader";
import { ChildSheet } from "@/features/mark-attendance/ui/ChildSheet";
import { MarkingBody } from "@/features/mark-attendance/ui/MarkingBody";

export default function MarkAttendanceScreen() {
  const { id, date, from } = useLocalSearchParams<{ id: string; date: string; from?: string }>();
  const exitHref = exitHrefOf(from, id);

  function leaveScreen() {
    router.replace(exitHref as any); // db-any-ok: href
  }

  const marking = useLessonMarking({ classId: id, date, laterLessons: 0, onSaved: leaveScreen });
  const { reload, loading, resolved, blocked, classTitle, role } = marking;
  const [child, setChild] = useState<string | null>(null);

  useEffect(() => {
    reload();
  }, [id, date]);

  if (loading || !isShowingDate(resolved, date)) {
    return <AttendanceLoading />;
  }

  if (blocked && !blocked.ok) {
    return (
      <BlockedLesson
        classTitle={classTitle}
        date={date}
        blocked={blocked}
        leaveScreen={leaveScreen}
      />
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-ground">
      <AttendanceHeader
        readOnly={roleView(role).readOnly}
        classTitle={classTitle}
        date={date}
        leaveScreen={leaveScreen}
      />
      <ScrollView
        testID="mark-attendance-roster"
        contentContainerClassName="px-5 pb-6"
        showsVerticalScrollIndicator={false}
      >
        <View className="rounded-[12px] border border-border bg-surface px-4 pb-4">
          <MarkingBody marking={marking} lessonName={classTitle} laterLessons={0} onChild={setChild} />
        </View>
      </ScrollView>
      {child ? (
        <ChildSheet id={child} informed={marking.told.has(child)} onClose={() => setChild(null)} />
      ) : null}
    </SafeAreaView>
  );
}
