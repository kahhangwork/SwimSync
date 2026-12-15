import React from "react";
import { View, Text } from "react-native";
import { progressLabel, type LessonProgress } from "@/lib/attendanceSummary";

const TONE = {
  "no-students": { box: "bg-status-neutral-bg border-status-neutral-border", text: "text-status-neutral-text" },
  upcoming:      { box: "bg-status-neutral-bg border-status-neutral-border", text: "text-status-neutral-text" },
  unmarked:      { box: "bg-status-warning-bg border-status-warning-border", text: "text-status-warning-text" },
  partial:       { box: "bg-status-warning-bg border-status-warning-border", text: "text-status-warning-text" },
  complete:      { box: "bg-status-success-bg border-status-success-border", text: "text-status-success-text" },
} as const;

export function ProgressChip({ progress }: { progress: LessonProgress }) {
  const tone = TONE[progress.kind];
  return (
    <View className={`self-start rounded-tag border px-1.5 py-0.5 ${tone.box}`}>
      <Text className={`text-label font-medium ${tone.text}`}>{progressLabel(progress)}</Text>
    </View>
  );
}
