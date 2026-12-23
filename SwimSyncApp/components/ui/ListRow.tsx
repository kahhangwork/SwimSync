import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Icon, type IconName } from "./Icon";

export function ListRow({
  icon,
  lead,
  title,
  strong = false,
  lines = [],
  end,
  last = false,
  label,
  onPress,
}: {
  icon?: IconName;
  lead?: React.ReactNode;
  title: string;
  strong?: boolean;
  lines?: React.ReactNode[];
  end?: React.ReactNode;
  last?: boolean;
  label?: string;
  onPress?: () => void;
}) {
  const shown = lines.filter(Boolean);
  return (
    <TouchableOpacity
      disabled={!onPress}
      onPress={onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={label}
      activeOpacity={0.7}
      className={`min-h-[54px] flex-row items-center gap-3 py-2 ${last ? "" : "border-b border-divider"}`}
    >
      {icon ? <Icon name={icon} size={22} color="#525252" /> : null}
      {lead}
      <View className="min-w-0 flex-1">
        <Text className={`text-app-row text-ink ${strong ? "font-semibold" : "font-medium"}`}>{title}</Text>
        {shown.map((line, i) =>
          typeof line === "string" ? (
            <Text key={i} className="text-app-sub leading-[22px] text-ink-secondary">{line}</Text>
          ) : (
            <React.Fragment key={i}>{line}</React.Fragment>
          )
        )}
      </View>
      {end === undefined ? <Icon name="next" size={22} color="#636363" /> : end}
    </TouchableOpacity>
  );
}

export function RowCard({ children }: { children: React.ReactNode }) {
  return <View className="rounded-[12px] border border-border bg-surface px-4 py-1.5">{children}</View>;
}

export function KeyValue({ name, value, last = false, struck = false }: { name: string; value: string; last?: boolean; struck?: boolean }) {
  return (
    <View className={`flex-row justify-between gap-4 py-2.5 ${last ? "" : "border-b border-divider"}`}>
      <Text className={`max-w-[60%] text-app-row text-ink-secondary ${struck ? "line-through" : ""}`}>{name}</Text>
      <Text className="min-w-0 flex-1 text-right text-app-row font-medium text-ink" style={{ fontVariant: ["tabular-nums"] }}>
        {value}
      </Text>
    </View>
  );
}
