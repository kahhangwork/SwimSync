import React from "react";
import { View, type ViewProps } from "react-native";

export const SURFACE = "bg-surface border border-border rounded-card p-4";

export function Surface({ className = "", children, ...rest }: ViewProps & { className?: string }) {
  return (
    <View className={`${SURFACE} ${className}`} {...rest}>
      {children}
    </View>
  );
}
