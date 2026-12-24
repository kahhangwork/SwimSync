import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Icon } from "@/components/ui/Icon";
import { Tag } from "@/components/ui/Tag";
import { stripeFor } from "@/lib/classColours";
import type { WeekLesson } from "../types";
import { firstName } from "../domain/marks";
import { namesOf, roleLine, whenOf, type LessonTag } from "../domain/todayView";

export function LessonRow(p: {
  lesson: WeekLesson;
  today: string;
  withDate?: boolean;
  tag?: LessonTag | null;
  showTold?: boolean;
  onPress: () => void;
}) {
  const { lesson: l, today, withDate = true, tag, showTold = false, onPress } = p;
  const idle = l.cancelled || l.role === "covered";
  const role = roleLine(l);
  const told = showTold && !l.cancelled ? l.children.filter((c) => l.told.includes(c.id) && c.status === null) : [];
  const names = namesOf(l.children);
  return (
    <TouchableOpacity
      testID={`lesson-row-${l.classId}-${l.date}`}
      onPress={onPress}
      accessibilityRole="button"
      activeOpacity={0.7}
      className="mb-2 min-h-[72px] flex-row items-center gap-3.5 rounded-[12px] border border-border bg-surface px-3.5 py-3"
    >
      <View className="w-1 self-stretch rounded-[2px]" style={{ backgroundColor: idle ? "#d4d4d4" : stripeFor(l.colour) }} />
      <View className="min-w-0 flex-1">
        <Text
          className={`text-app-row font-semibold ${l.cancelled ? "text-ink-muted line-through" : "text-ink"}`}
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {whenOf(l, withDate ? today : l.date)}, {l.title}
        </Text>
        {names ? <Text className="text-app-sub leading-[22px] text-ink-secondary">{names}</Text> : null}
        <Text className="text-app-sub leading-[22px] text-ink-secondary">
          {l.cancelled ? (l.cancelReason ?? "Cancelled by the school") : [l.location === "—" || l.role === "covered" ? null : l.location, role].filter(Boolean).join(". ")}
        </Text>
        {told.length > 0 ? (
          <Text className="text-app-sub font-medium leading-[22px] text-status-info-text">
            {told.map((c) => firstName(c.name)).join(" and ")} absent, parent informed
          </Text>
        ) : null}
      </View>
      {tag ? <Tag {...tag} className="self-center" /> : <Icon name="next" size={20} color="#636363" />}
    </TouchableOpacity>
  );
}
