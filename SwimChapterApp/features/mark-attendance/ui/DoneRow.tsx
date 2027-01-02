import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Icon } from "@/components/ui/Icon";
import type { WeekLesson } from "../types";
import { savedTally, whenOf } from "../domain/todayView";

export function DoneRow(p: { lesson: WeekLesson; today: string; onPress: () => void }) {
  const words = savedTally(p.lesson);
  const off = words === "Rained out" || words === "Cancelled";
  return (
    <TouchableOpacity
      testID={`done-row-${p.lesson.classId}-${p.lesson.date}`}
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={`Edit ${whenOf(p.lesson, p.today)}, ${p.lesson.title}. ${words}`}
      activeOpacity={0.7}
      className="mb-2.5 min-h-[64px] flex-row items-center gap-3 rounded-[12px] border border-border bg-surface px-3.5 py-3"
    >
      <View
        className="h-[30px] w-[30px] items-center justify-center rounded-full"
        style={{ backgroundColor: off ? "#737373" : "#166534" }}
      >
        <Icon name={off ? "stop" : "tick"} size={18} color="#ffffff" />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-app-row font-semibold text-ink" style={{ fontVariant: ["tabular-nums"] }}>
          {whenOf(p.lesson, p.today)}, {p.lesson.title}
        </Text>
        <Text className="text-app-sub leading-[22px] text-ink-secondary">{words}</Text>
      </View>
      <Text className="text-app-row font-semibold text-primary-hover">Edit</Text>
    </TouchableOpacity>
  );
}
