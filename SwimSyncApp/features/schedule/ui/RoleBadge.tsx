import React from "react";
import { View, Text } from "react-native";
import { roleBadge, type LessonRole } from "@/lib/coachRoster";

export function RoleBadge({ role }: { role: LessonRole }) {
  const label = roleBadge(role);
  if (!label) return null;
  return (
    <View className="self-start rounded-tag border border-border-strong bg-surface px-1.5 py-0.5 mt-1">
      <Text className="text-label font-medium text-ink-secondary">{label}</Text>
    </View>
  );
}
