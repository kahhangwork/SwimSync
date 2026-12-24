import React from "react";
import { View } from "react-native";
import { Feather } from "@expo/vector-icons";

const GLYPH = {
  tick: "check",
  week: "calendar",
  person: "user",
  absent: "user-x",
  rain: "cloud-rain",
  stop: "slash",
  pin: "map-pin",
  more: "more-horizontal",
  close: "x",
  back: "chevron-left",
  next: "chevron-right",
  gift: "gift",
  card: "credit-card",
  screen: "monitor",
  lock: "lock",
  out: "log-out",
  warning: "alert-triangle",
  clock: "clock",
  find: "search",
  eye: "eye",
  home: "home",
  chat: "message-circle",
  plus: "plus",
  save: "download",
  people: "users",
  up: "arrow-up",
  flag: "flag",
  help: "help-circle",
} as const;

export type IconName = keyof typeof GLYPH;

export function Icon({ name, size = 22, color = "#0a0a0a" }: { name: IconName; size?: number; color?: string }) {
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Feather name={GLYPH[name]} size={Math.round(size * 0.86)} color={color} />
    </View>
  );
}
