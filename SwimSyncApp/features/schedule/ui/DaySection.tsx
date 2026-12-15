import React from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { formatAttendees, isFinished } from "@/lib/attendanceSummary";
import { SURFACE } from "@/components/ui/Surface";
import type { WeekLesson } from "../types";
import { formatTime, dayHeading } from "../domain/scheduleFormat";
import { ProgressChip } from "./ProgressChip";
import { RoleBadge } from "./RoleBadge";

export function DaySection({
  group,
  tappable,
  open,
  onToggle,
  onOpenLesson,
}: {
  group: { date: string; items: WeekLesson[] };
  tappable: boolean;
  open: boolean;
  onToggle: (date: string) => void;
  onOpenLesson: (l: WeekLesson) => void;
}) {
  const allMarked = group.items.every((l) => isFinished(l.progress));
  return (
    <View className="mb-2">
      <TouchableOpacity
        onPress={() => onToggle(group.date)}
        className="flex-row items-center gap-2 min-h-11"
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Ionicons
          name={open ? "chevron-down" : "chevron-forward"}
          size={14}
          color="#525252"
        />
        <Text className="text-body font-semibold text-ink">
          {dayHeading(group.date)}
        </Text>
        <Text className="text-body-secondary text-ink-muted">
          {group.items.length === 1 ? "1 lesson" : `${group.items.length} lessons`}
        </Text>
        {allMarked && (
          <Ionicons name="checkmark-circle" size={14} color="#166534" />
        )}
      </TouchableOpacity>

      {open && (
        <View className="gap-2 pl-6">
          {group.items.map((l) => (
            <TouchableOpacity
              key={`${l.classId}:${l.date}`}
              activeOpacity={tappable ? 0.8 : 1}
              onPress={() =>
                tappable
                  ? onOpenLesson(l)
                  :
                    router.push(`/(coach)/classes/${l.classId}/roster`)
              }
            >
              <View className={SURFACE}>
                <View className="flex-row items-start justify-between">
                  <View className="flex-1">
                    <Text
                      className={`text-body font-semibold ${
                        l.cancelled ? "text-ink-muted line-through" : "text-ink"
                      }`}
                    >
                      {l.title}
                    </Text>
                    <Text className="text-body-secondary text-ink-secondary mt-0.5">
                      {formatTime(l.startTime)} – {formatTime(l.endTime)}
                    </Text>
                    {l.cancelled && (
                      <Text className="text-body-secondary font-semibold text-ink-secondary mt-0.5">
                        Cancelled by your admin
                      </Text>
                    )}
                    <RoleBadge role={l.role} />
                  </View>
                  <ProgressChip progress={l.progress} />
                </View>
                <Text className="text-body-secondary text-ink-secondary mt-1">
                  {formatAttendees(l.students, l.guests)}
                  {l.summary ? ` · ${l.summary}` : ""}
                </Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
}
