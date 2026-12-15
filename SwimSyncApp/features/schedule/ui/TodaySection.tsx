import React from "react";
import { View, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { isNowInRange } from "@/lib/timeOfDay";
import { formatAttendees, isFinished } from "@/lib/attendanceSummary";
import { canMark } from "@/lib/coachRoster";
import { Button } from "@/components/ui/Button";
import { SURFACE } from "@/components/ui/Surface";
import { formatTime, dayHeading } from "../domain/scheduleFormat";
import { ProgressChip } from "./ProgressChip";
import { RoleBadge } from "./RoleBadge";
import type { useWeek } from "../domain/useWeek";
import type { useScheduleSections } from "../domain/useScheduleSections";

type Week = ReturnType<typeof useWeek>;
type Sections = ReturnType<typeof useScheduleSections>;

export function TodaySection(p: Pick<Week, "showsTodaySection" | "todayDate" | "nowMins"> & Pick<Sections, "todayLessons" | "todayStudents" | "todayGuests" | "openAttendance"> & {
  blockerShown: boolean;
}) {
  const { showsTodaySection, todayDate, nowMins, todayLessons, todayStudents, todayGuests, openAttendance, blockerShown } = p;
  return (
    <>
      {showsTodaySection && (
        <View className="mb-5">
          <Text className="text-label font-semibold text-ink-muted">
            Today · {dayHeading(todayDate)}
          </Text>
          <Text className="text-body-secondary text-ink-secondary mb-2">
            {todayLessons.length === 0
              ? "No lessons today."
              : `${todayLessons.length === 1 ? "1 lesson" : `${todayLessons.length} lessons`} · ${formatAttendees(todayStudents, todayGuests)}`}
          </Text>

          <View className="gap-3">
            {todayLessons.map((l) => {
              const isActive = isNowInRange(l.startTime, l.endTime, nowMins);
              return (
                <View
                  key={`${l.classId}:${l.date}`}
                  className={`${SURFACE} ${isActive ? "border-border-strong" : ""}`}
                >
                  {isActive && (
                    <View className="flex-row items-center gap-1.5 mb-2">
                      <View className="w-2 h-2 rounded-full bg-status-success-text" />
                      <Text className="text-label font-semibold text-ink">
                        Now
                      </Text>
                    </View>
                  )}

                  <View className="flex-row items-start justify-between mb-3">
                    <View className="flex-1">
                      <Text
                        className={`text-headline font-semibold ${
                          l.cancelled ? "text-ink-muted line-through" : "text-ink"
                        }`}
                      >
                        {l.title}
                      </Text>
                      {l.cancelled && (
                        <Text className="text-body-secondary font-semibold text-ink-secondary mt-0.5">
                          Cancelled by your admin — nothing to mark
                        </Text>
                      )}
                      <View className="flex-row items-center gap-1.5 mt-1">
                        <Ionicons name="time-outline" size={13} color="#6b6b6b" />
                        <Text className="text-body-secondary text-ink-secondary">
                          {formatTime(l.startTime)} – {formatTime(l.endTime)}
                        </Text>
                      </View>
                      <View className="flex-row items-center gap-1.5 mt-0.5">
                        <Ionicons name="location-outline" size={13} color="#6b6b6b" />
                        <Text className="text-body-secondary text-ink-secondary">
                          {l.location}
                        </Text>
                      </View>
                      <RoleBadge role={l.role} />
                    </View>
                    <ProgressChip progress={l.progress} />
                  </View>

                  <Text className="text-body-secondary text-ink-secondary mb-3 -mt-1">
                    {formatAttendees(l.students, l.guests)}
                    {l.summary ? ` · ${l.summary}` : ""}
                  </Text>

                  <Button
                    label={
                      !canMark(l.role)
                        ? "View lesson"
                        : isFinished(l.progress)
                          ? "Edit attendance"
                          : "Mark Attendance"
                    }
                    variant={
                      !canMark(l.role) || isFinished(l.progress) || blockerShown
                        ? "secondary"
                        : "primary"
                    }
                    onPress={() => openAttendance(l)}
                  />
                </View>
              );
            })}
          </View>
        </View>
      )}
    </>
  );
}
