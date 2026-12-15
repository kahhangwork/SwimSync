import React, { useState } from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { progressLabel } from "@/lib/attendanceSummary";
import { blockedMonths, dayHeading } from "../domain/scheduleFormat";
import { Button } from "@/components/ui/Button";
import type { useScheduleSections } from "../domain/useScheduleSections";

type Sections = ReturnType<typeof useScheduleSections>;

const FOLD_ABOVE = 5;
const COLLAPSED_ROWS = 3;

export function NeedsMarkingSection(p: Pick<Sections, "visibleNeedsMarking" | "openAttendance">) {
  const { visibleNeedsMarking, openAttendance } = p;
  const [showAll, setShowAll] = useState(false);
  if (visibleNeedsMarking.length === 0) return null;

  const folds = visibleNeedsMarking.length > FOLD_ABOVE;
  const rows = folds && !showAll ? visibleNeedsMarking.slice(0, COLLAPSED_ROWS) : visibleNeedsMarking;
  const oldest = visibleNeedsMarking[visibleNeedsMarking.length - 1];
  const open = (item: (typeof visibleNeedsMarking)[number]) =>
    openAttendance({ classId: item.class_id, date: item.date, sessionId: item.session_id });

  return (
    <View className="mb-5 bg-status-danger-bg border border-status-danger-border rounded-card p-4">
      <Text className="text-headline font-semibold text-status-danger-text">
        Needs marking ({visibleNeedsMarking.length})
      </Text>
      <Text className="text-body text-ink mt-1">
        {blockedMonths(visibleNeedsMarking.map((i) => i.date))} can&apos;t be billed until
        these lessons are marked.
      </Text>

      <Button label="Mark oldest lesson" onPress={() => open(oldest)} className="mt-3" />

      <View className="gap-2 mt-3">
        {rows.map((item) => (
          <TouchableOpacity
            key={`${item.class_id}:${item.date}`}
            onPress={() => open(item)}
            activeOpacity={0.8}
            accessibilityRole="button"
          >
            <View className="flex-row items-center gap-3 bg-surface border border-border rounded-card px-4 py-3 min-h-11">
              <View className="flex-1">
                <Text className="text-body font-semibold text-ink">{item.class_title}</Text>
                <Text className="text-body-secondary text-ink-secondary">
                  {dayHeading(item.date)}
                </Text>
                <Text className="text-body-secondary text-ink-secondary">
                  {progressLabel(item.progress)}
                  {item.summary ? ` · ${item.summary}` : ""}
                </Text>
              </View>
              <View className="flex-row items-center gap-1">
                <Text className="text-body font-semibold text-primary">Mark</Text>
                <Ionicons name="chevron-forward" size={14} color="#2563eb" />
              </View>
            </View>
          </TouchableOpacity>
        ))}
      </View>

      {folds && (
        <TouchableOpacity
          onPress={() => setShowAll(!showAll)}
          className="min-h-11 justify-center mt-1"
          accessibilityRole="button"
        >
          <Text className="text-body font-semibold text-primary">
            {showAll ? "Show fewer" : `Show all ${visibleNeedsMarking.length}`}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}
