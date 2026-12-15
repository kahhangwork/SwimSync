import React from "react";
import { View, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { roleNotice } from "@/lib/coachRoster";

export default function RoleNotice(p: { notice: ReturnType<typeof roleNotice> }) {
  const { notice } = p;
  return (
    <>
      {notice ? (
        <View className="rounded-card border border-status-info-border bg-status-info-bg p-4">
          <View className="flex-row items-center gap-2">
            <Ionicons name="eye-outline" size={16} color="#1e40af" />
            <Text className="text-body font-semibold text-status-info-text">
              {notice.title}
            </Text>
          </View>
          <Text className="text-body-secondary text-ink mt-1">
            {notice.detail}
          </Text>
        </View>
      ) : (
        <Text className="text-body-secondary text-ink-secondary">
          Tap a status for each student
        </Text>
      )}
    </>
  );
}
