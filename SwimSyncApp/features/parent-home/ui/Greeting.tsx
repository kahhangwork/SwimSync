import React from "react";
import { View, Text } from "react-native";
import type { useParentHome } from "../domain/useParentHome";

type Home = ReturnType<typeof useParentHome>;

export function Greeting(p: Pick<Home, "session">) {
  const { session } = p;
  return (
    <View className="mb-5">
      <Text className="text-body-secondary text-ink-secondary">Welcome back,</Text>
      <Text className="text-display font-semibold text-ink">
        {session?.fullName ?? "—"}
      </Text>
    </View>
  );
}
