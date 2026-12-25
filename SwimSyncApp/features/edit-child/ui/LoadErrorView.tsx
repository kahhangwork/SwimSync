import React from "react";
import { Text } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";

export function LoadErrorView() {
  return (
    <Screen className="items-center justify-center px-6">
      <Ionicons name="alert-circle-outline" size={40} color="#6b6b6b" />
      <Text className="text-body text-ink-secondary mt-3 text-center">
        Could not load this child&rsquo;s profile.
      </Text>
      <Button variant="link" label="Go Back" onPress={() => router.back()} className="mt-2" />
    </Screen>
  );
}
