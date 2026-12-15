import React from "react";
import { Text } from "react-native";
import type { StudentCoverage } from "../lib/packageCoverage";

export default function PackageBadge({
  coverage,
}: {
  coverage: StudentCoverage | undefined;
}) {
  if (!coverage) return null;

  if (coverage.coverage === "ad_hoc") {
    return <Text className="text-body-secondary text-ink-secondary">Ad-hoc</Text>;
  }

  const n = coverage.lessonsRemaining ?? 0;
  const label = coverage.coverage === "mixed" ? "Mixed" : "Package";
  return (
    <Text className="text-body-secondary text-ink-secondary">
      {label} · {n} left
    </Text>
  );
}
