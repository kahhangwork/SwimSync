import React, { useEffect } from "react";
import { SafeAreaView, ScrollView } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAttendanceLoad } from "@/features/mark-attendance/domain/useAttendanceLoad";
import { useSaveAttendance } from "@/features/mark-attendance/domain/useSaveAttendance";
import { useMarking } from "@/features/mark-attendance/domain/useMarking";
import { exitHrefOf } from "@/features/mark-attendance/domain/exitHref";
import { isShowingDate, roleView } from "@/features/mark-attendance/domain/screenState";
import AttendanceLoading from "@/features/mark-attendance/ui/AttendanceLoading";
import BlockedLesson from "@/features/mark-attendance/ui/BlockedLesson";
import AttendanceHeader from "@/features/mark-attendance/ui/AttendanceHeader";
import RoleNotice from "@/features/mark-attendance/ui/RoleNotice";
import StudentMarkList from "@/features/mark-attendance/ui/StudentMarkList";
import CoachesPresent from "@/features/mark-attendance/ui/CoachesPresent";
import SetAllMenu from "@/features/mark-attendance/ui/SetAllMenu";
import AttendanceActions from "@/features/mark-attendance/ui/AttendanceActions";

export default function MarkAttendanceScreen() {
  const { id } = useLocalSearchParams<{
    id: string;
    date: string;
  }>();
  const { date, from } = useLocalSearchParams<{
    date: string;
    from?: string;
  }>();

  const exitHref = exitHrefOf(from, id);

  function leaveScreen() {
    router.replace(exitHref as any); // db-any-ok: href
  }

  const {
    classTitle,
    students,
    attendance,
    setAttendance,
    loadedStatuses,
    resolved,
    setResolved,
    loading,
    blocked,
    shadowsHere,
    setShadowsHere,
    role,
    load,
  } = useAttendanceLoad(id, date);
  const { saving, handleSave } = useSaveAttendance({
    id,
    date,
    students,
    attendance,
    resolved,
    setResolved,
    shadowsHere,
    loadedStatuses,
    leaveScreen,
  });
  const { menuOpen, setMenuOpen, setTop, setSub, onSetAll } = useMarking(
    students,
    attendance,
    setAttendance
  );

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const { readOnly, notice } = roleView(role);

  return (
    <SafeAreaView className="flex-1 bg-ground">
      <AttendanceHeader
        readOnly={readOnly}
        classTitle={classTitle}
        date={date}
        leaveScreen={leaveScreen}
      />

      <ScrollView
        testID="mark-attendance-roster"
        contentContainerClassName="px-5 pb-6 gap-3"
        showsVerticalScrollIndicator={false}
      >
        <RoleNotice notice={notice} />

        <StudentMarkList
          students={students}
          attendance={attendance}
          readOnly={readOnly}
          setTop={setTop}
          setSub={setSub}
        />

        <CoachesPresent
          readOnly={readOnly}
          shadowsHere={shadowsHere}
          setShadowsHere={setShadowsHere}
        />
      </ScrollView>

      {!readOnly && (
        <AttendanceActions
          hasStudents={students.length > 0}
          menuOpen={menuOpen}
          setMenuOpen={setMenuOpen}
          saving={saving}
          onSave={handleSave}
        />
      )}

      <SetAllMenu menuOpen={menuOpen} setMenuOpen={setMenuOpen} onSetAll={onSetAll} />
    </SafeAreaView>
  );
}
