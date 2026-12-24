import React from "react";
import { Text, View } from "react-native";
import { Icon, type IconName } from "./Icon";
import type { Tone } from "./Tag";

const NOTE_BOX: Record<Tone, string> = {
  neutral: "bg-status-neutral-bg border-status-neutral-border",
  info: "bg-status-info-bg border-status-info-border",
  warning: "bg-status-warning-bg border-status-warning-border",
  danger: "bg-status-danger-bg border-status-danger-border",
  success: "bg-status-success-bg border-status-success-border",
};

const NOTE_TITLE: Record<Tone, string> = {
  neutral: "text-status-neutral-text",
  info: "text-status-info-text",
  warning: "text-status-warning-text",
  danger: "text-status-danger-text",
  success: "text-status-success-text",
};

const NOTE_ICON: Record<Tone, string> = {
  neutral: "#525252",
  info: "#1e40af",
  warning: "#92400e",
  danger: "#b91c1c",
  success: "#166534",
};

export function NoteBox({
  tone,
  title,
  detail,
  icon,
  children,
}: {
  tone: Tone;
  title?: string;
  detail?: string;
  icon?: IconName;
  children?: React.ReactNode;
}) {
  const glyph = icon ?? (tone === "success" ? "tick" : tone === "info" ? "clock" : "warning");
  return (
    <View className={`mb-3.5 flex-row gap-3 rounded-[12px] border px-4 py-3.5 ${NOTE_BOX[tone]}`}>
      <Icon name={glyph} size={22} color={NOTE_ICON[tone]} />
      <View className="min-w-0 flex-1">
        {title ? <Text className={`text-app-row font-semibold ${NOTE_TITLE[tone]}`}>{title}</Text> : null}
        {detail ? <Text className="text-app-row text-ink">{detail}</Text> : null}
        {children}
      </View>
    </View>
  );
}
