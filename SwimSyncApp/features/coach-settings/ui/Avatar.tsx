import React from "react";
import { View, Text } from "react-native";
import type { useCoachSettings } from "../domain/useCoachSettings";

type Settings = ReturnType<typeof useCoachSettings>;

function coachTitle(fullName: string | null | undefined): string {
  const name = (fullName ?? "").trim();
  if (!name) return "Coach —";
  return /^coach\b/i.test(name) ? name : `Coach ${name}`;
}

export function Avatar(p: Pick<Settings, "session">) {
  const { session } = p;
  return (
    <>
      <View className="mb-5">
        <Text className="text-display font-semibold text-ink">
          {coachTitle(session?.fullName)}
        </Text>
        <Text className="text-body-secondary text-ink-secondary">{session?.email ?? "—"}</Text>
      </View>
    </>
  );
}
