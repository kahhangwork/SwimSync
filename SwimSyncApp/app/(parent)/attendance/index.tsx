import React, { useCallback } from "react";
import { ScrollView, SafeAreaView } from "react-native";
import { useFocusEffect } from "expo-router";
import { useParentAttendance } from "@/features/parent-attendance/domain/useParentAttendance";
import { Header } from "@/features/parent-attendance/ui/Header";
import { ChildSelector } from "@/features/parent-attendance/ui/ChildSelector";
import { FilterChips } from "@/features/parent-attendance/ui/FilterChips";
import { UpcomingSection } from "@/features/parent-attendance/ui/UpcomingSection";
import { HistoryList } from "@/features/parent-attendance/ui/HistoryList";

export default function AttendanceScreen() {
  const {
    children,
    selectedChildId,
    setSelectedChildId,
    records,
    filter,
    setFilter,
    loadingChildren,
    loadingRecords,
    hasExpectedLesson,
    upcoming,
    loadChildren,
    loadAttendance,
    selectedChild,
    filtered,
  } = useParentAttendance();

  useFocusEffect(
    useCallback(() => {
      loadChildren();
    }, [loadChildren])
  );

  useFocusEffect(
    useCallback(() => {
      loadAttendance();
    }, [loadAttendance])
  );

  return (
    <SafeAreaView className="flex-1 bg-ground">
      <Header />

      <ChildSelector loadingChildren={loadingChildren} children={children} selectedChildId={selectedChildId} setSelectedChildId={setSelectedChildId} />

      <FilterChips filter={filter} setFilter={setFilter} />

      <ScrollView
        contentContainerClassName="px-5 pb-10 gap-2"
        showsVerticalScrollIndicator={false}
      >
        <UpcomingSection loadingRecords={loadingRecords} selectedChild={selectedChild} upcoming={upcoming} records={records} />

        <HistoryList loadingRecords={loadingRecords} children={children} selectedChild={selectedChild} records={records} hasExpectedLesson={hasExpectedLesson} filtered={filtered} filter={filter} />
      </ScrollView>
    </SafeAreaView>
  );
}
