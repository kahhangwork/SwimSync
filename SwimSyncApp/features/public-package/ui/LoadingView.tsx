import React from "react";
import { Text, View } from "react-native";

export function LoadingView() {
  return (
    <>
      <View className="flex-1 bg-ground items-center justify-center">
        <Text className="text-body text-ink-secondary">Loading package…</Text>
      </View>
    </>
  );
}
