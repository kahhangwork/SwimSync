import React from "react";
import { Text } from "react-native";

export const SECTION_HEADING = "text-label font-semibold text-ink-muted";

export function SectionHeading({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <Text accessibilityRole="header" className={`${SECTION_HEADING} ${className}`}>
      {children}
    </Text>
  );
}
