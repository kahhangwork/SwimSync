import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Tag, type Tone } from "@/components/ui/Tag";
import type { TimelineEntry, UpdateStatus } from "@/lib/progressTimeline";

const LOOK: Record<TimelineEntry["look"], { icon: IconName; color: string; box: string }> = {
  update: { icon: "chat", color: "#1e40af", box: "bg-status-info-bg" },
  grade: { icon: "tick", color: "#166534", box: "bg-status-success-bg" },
  up: { icon: "up", color: "#ffffff", box: "bg-menu" },
  level: { icon: "flag", color: "#525252", box: "bg-status-neutral-bg" },
};

const STATUS: Record<UpdateStatus, { label: string; tone: Tone }> = {
  waiting: { label: "With the school", tone: "info" },
  shared: { label: "Shared", tone: "success" },
  not_shared: { label: "Not shared", tone: "neutral" },
  taken_back: { label: "Not shared", tone: "neutral" },
};

export function Timeline(p: { entries: readonly TimelineEntry[]; onChange?: (entry: TimelineEntry) => void }) {
  const { entries, onChange } = p;
  return (
    <View testID="timeline">
      {entries.map((entry, i) => {
        const look = LOOK[entry.look];
        const status = entry.update?.status ? STATUS[entry.update.status] : null;
        const last = i === entries.length - 1;
        return (
          <View key={entry.key} className="flex-row gap-3">
            <View className="items-center">
              <View className={`h-9 w-9 items-center justify-center rounded-full ${look.box}`}>
                <Icon name={look.icon} size={18} color={look.color} />
              </View>
              {last ? null : <View className="w-0.5 flex-1 bg-border" />}
            </View>
            <View className={`min-w-0 flex-1 pt-1 ${last ? "" : "pb-5"}`}>
              <View className="flex-row flex-wrap items-center justify-between gap-2">
                <Text className="text-app-sub text-ink-secondary">{entry.when}</Text>
                {status ? <Tag label={status.label} tone={status.tone} /> : null}
              </View>
              {entry.update ? <Text className="text-app-row text-ink">{entry.update.words}</Text> : null}
              {entry.changes.map((change, n) => (
                <View key={`${n}:${change.title}`} className={n > 0 ? "mt-1.5" : ""}>
                  <Text className="text-app-row font-semibold text-ink">{change.title}</Text>
                  {change.detail ? <Text className="text-app-sub text-ink-secondary">{change.detail}</Text> : null}
                </View>
              ))}
              {onChange && entry.update?.canChange ? (
                <TouchableOpacity onPress={() => onChange(entry)} accessibilityRole="button" className="min-h-11 justify-center self-start">
                  <Text className="text-app-row font-semibold text-primary-hover">Change</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}
