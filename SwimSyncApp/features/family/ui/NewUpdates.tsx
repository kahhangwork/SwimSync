import React from "react";
import { Text, TouchableOpacity } from "react-native";
import { Icon } from "@/components/ui/Icon";
import type { Family } from "../types";
import { useNewUpdates } from "../domain/useNewUpdates";

export function NewUpdates({ family, onOpen }: { family: Family; onOpen: (childId: string) => void }) {
  return useNewUpdates(family).map((child) => (
    <TouchableOpacity
      key={child.id}
      testID={`new-update-${child.id}`}
      onPress={() => onOpen(child.id)}
      accessibilityRole="button"
      activeOpacity={0.7}
      className="mb-3 min-h-[46px] flex-row items-center gap-3 rounded-[12px] border border-status-info-border bg-status-info-bg px-4 py-3"
    >
      <Icon name="chat" color="#1e40af" />
      <Text className="min-w-0 flex-1 text-app-row font-semibold text-status-info-text">New update for {child.name}</Text>
      <Icon name="next" color="#1e40af" />
    </TouchableOpacity>
  ));
}
