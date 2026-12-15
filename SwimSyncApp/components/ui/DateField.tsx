import React from "react";
import { Platform, TextInput } from "react-native";

const INPUT = "min-h-11 border border-border-strong rounded-control px-3 text-body text-ink bg-surface";

const WEB_INPUT: React.CSSProperties = {
  boxSizing: "border-box",
  width: "100%",
  minHeight: 44,
  padding: "0 12px",
  border: "1px solid #d4d4d4",
  borderRadius: 6,
  background: "#ffffff",
  color: "#0a0a0a",
  fontFamily: "inherit",
  fontSize: 14,
};

export function DateField({
  value,
  onChange,
  accessibilityLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  accessibilityLabel: string;
}) {
  if (Platform.OS === "web") {
    return (
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="YYYY-MM-DD"
        aria-label={accessibilityLabel}
        style={WEB_INPUT}
      />
    );
  }
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder="YYYY-MM-DD"
      accessibilityLabel={accessibilityLabel}
      className={INPUT}
      placeholderTextColor="#6b6b6b"
    />
  );
}
