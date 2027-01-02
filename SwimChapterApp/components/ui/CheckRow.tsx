import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Icon } from "./Icon";

export function CheckRow({
  checked,
  title,
  detail,
  disabled = false,
  onPress,
}: {
  checked: boolean;
  title: string;
  detail?: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      aria-checked={checked}
      activeOpacity={0.7}
      className="mb-3 min-h-[52px] flex-row items-center gap-3"
    >
      <View
        className={`h-6 w-6 items-center justify-center rounded-control ${checked ? "bg-primary" : "bg-surface"}`}
        style={{ borderWidth: 1.5, borderColor: checked ? "#2563eb" : "#737373" }}
      >
        {checked ? <Icon name="tick" size={18} color="#ffffff" /> : null}
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-app-row text-ink">{title}</Text>
        {detail ? <Text className="text-app-sub text-ink-secondary">{detail}</Text> : null}
      </View>
    </TouchableOpacity>
  );
}
