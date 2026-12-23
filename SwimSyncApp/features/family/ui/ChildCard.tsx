import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Disc } from "@/components/ui/Disc";
import { Icon } from "@/components/ui/Icon";
import type { Child, Family } from "../types";
import { schoolOf } from "../domain/family";
import { dayWord, formatTime } from "../domain/format";
import { PackLeft } from "./PackLeft";

export function classLine(child: Child, f: Family): string {
  if (!child.active) return "No longer attending";
  if (child.classes.length === 0) {
    const booked = f.upcoming.find((l) => l.childId === child.id);
    return booked ? `${booked.kind === "trial" ? "Trial" : "Lesson"} booked, ${booked.cls.title}` : "Not in a class yet";
  }
  return child.classes.map((c) => `${c.title}, ${dayWord(c.day)}, ${formatTime(c.start)}`).join("\n");
}

export function ChildCard({ family, child, onPress }: { family: Family; child: Child; onPress: () => void }) {
  const skills = child.level && child.level.skills.length > 0 ? child.level : null;
  const school = family.schools.length > 1 ? schoolOf(family, child.schoolId)?.name : null;
  return (
    <TouchableOpacity
      testID={`child-card-${child.id}`}
      onPress={onPress}
      accessibilityRole="button"
      activeOpacity={0.7}
      className="mb-3 rounded-[12px] border border-border bg-surface p-4"
    >
      <View className="flex-row items-center gap-3">
        <Disc name={child.fullName} />
        <View className="min-w-0 flex-1">
          <Text className="text-app-section font-semibold text-ink">{child.name}</Text>
          <Text className="text-app-sub text-ink-secondary">{classLine(child, family)}</Text>
          {school ? <Text className="text-app-sub text-ink-secondary">{school}</Text> : null}
        </View>
        <Icon name="next" size={22} color="#0a0a0a" />
      </View>
      {child.active && (child.classes.length > 0 || skills) ? (
        <View className="mt-3.5 border-t border-divider pt-3.5">
          <PackLeft family={family} child={child} />
          {skills ? (
            <Text className="text-app-sub text-ink-secondary">
              {skills.label}: {skills.done} of {skills.skills.length} skills done
            </Text>
          ) : null}
        </View>
      ) : null}
    </TouchableOpacity>
  );
}
