import React from "react";
import { ActivityIndicator } from "react-native";
import { Screen } from "@/components/ui/Screen";

export function LoadingView() {
  return (
    <Screen className="items-center justify-center">
      <ActivityIndicator size="large" color="#2563eb" />
    </Screen>
  );
}
