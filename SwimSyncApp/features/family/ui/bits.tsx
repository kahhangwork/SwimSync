import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Icon, type IconName } from "@/components/ui/Icon";

export const TABULAR = { fontVariant: ["tabular-nums" as const] };

type Look = "main" | "plain" | "onBlue" | "ghost";

const BOX: Record<Look, string> = {
  main: "bg-primary",
  plain: "border border-border-strong bg-surface",
  onBlue: "bg-surface",
  ghost: "border",
};
const LABEL: Record<Look, string> = {
  main: "text-white",
  plain: "text-ink",
  onBlue: "text-primary-hover",
  ghost: "text-white",
};
const ICON: Record<Look, string> = { main: "#ffffff", plain: "#0a0a0a", onBlue: "#1d4ed8", ghost: "#ffffff" };

export function Press(p: {
  label: string;
  look?: Look;
  icon?: IconName;
  disabled?: boolean;
  className?: string;
  onPress: () => void;
}) {
  const { label, look = "main", icon, disabled = false, className = "", onPress } = p;
  const grey = disabled && look === "main";
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      activeOpacity={0.8}
      className={`min-h-[46px] flex-row items-center justify-center gap-2 rounded-[8px] px-3 ${grey ? "bg-selected" : BOX[look]} ${className}`}
      style={look === "ghost" ? { borderColor: "rgba(255,255,255,0.65)" } : undefined}
    >
      {icon ? <Icon name={icon} size={18} color={ICON[look]} /> : null}
      <Text className={`text-center text-app-row font-semibold ${grey ? "text-ink-secondary" : LABEL[look]}`}>{label}</Text>
    </TouchableOpacity>
  );
}

export function Choice(p: { label: string; on: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: p.on }}
      aria-pressed={p.on}
      className={`min-h-[46px] items-center justify-center rounded-[8px] bg-surface px-3 ${p.on ? "border-2 border-ink" : "border border-border-strong"}`}
      style={{ flexGrow: 1, flexBasis: 90 }}
    >
      <Text className={`text-center text-app-row text-ink ${p.on ? "font-semibold" : "font-medium"}`}>{p.label}</Text>
    </TouchableOpacity>
  );
}

export function LinkText(p: { label: string; icon?: IconName; disabled?: boolean; className?: string; onPress: () => void }) {
  return (
    <TouchableOpacity
      onPress={p.onPress}
      disabled={p.disabled}
      accessibilityRole="button"
      className={`min-h-11 flex-row items-center gap-1.5 self-start ${p.className ?? ""}`}
    >
      {p.icon ? <Icon name={p.icon} size={18} color="#1d4ed8" /> : null}
      <Text className="text-app-row font-semibold text-primary-hover">{p.label}</Text>
    </TouchableOpacity>
  );
}

export function SectionHead(p: { title: string; first?: boolean; afterCards?: boolean; children?: React.ReactNode }) {
  return (
    <View className={`mb-2 flex-row items-center justify-between ${p.first ? "" : p.afterCards ? "mt-3.5" : "mt-[26px]"}`}>
      <Text accessibilityRole="header" className="text-app-section font-semibold text-ink">{p.title}</Text>
      {p.children ? <View className="-my-3">{p.children}</View> : null}
    </View>
  );
}

export function Card({ children, className = "", testID }: { children: React.ReactNode; className?: string; testID?: string }) {
  return <View testID={testID} className={`rounded-[12px] border border-border bg-surface p-4 ${className}`}>{children}</View>;
}

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <View className="px-5 pb-1 pt-6">
      <Text accessibilityRole="header" className="text-app-title font-semibold text-ink">{title}</Text>
      {sub ? <Text className="text-app-sub text-ink-secondary">{sub}</Text> : null}
      {children}
    </View>
  );
}

export function Beads({ left, all }: { left: number; all: number }) {
  return (
    <View accessibilityRole="image" accessibilityLabel={`${left} of ${all} lessons left`} className="mb-2 mt-3 flex-row items-center">
      <View className="absolute left-0 right-0 h-0.5" style={{ backgroundColor: "#94a3b8" }} />
      {Array.from({ length: all }, (_, i) => (
        <View
          key={i}
          className="h-4 rounded-full border"
          style={{
            flex: 1,
            marginHorizontal: all > 20 ? 0 : 1,
            backgroundColor: i < left ? "#2563eb" : "#ffffff",
            borderColor: i < left ? "#1d4ed8" : "#94a3b8",
          }}
        />
      ))}
    </View>
  );
}

export function Problem({ text }: { text: string }) {
  return (
    <Text accessibilityRole="alert" className="mb-2 text-app-row font-medium text-status-danger-text">{text}</Text>
  );
}
