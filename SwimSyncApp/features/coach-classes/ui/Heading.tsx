import React from "react";
import { View, Text } from "react-native";

export function Heading() {
  return (
    <View className="mb-5">
      <Text className="text-display font-semibold text-ink">My Classes</Text>
      <Text className="text-body-secondary text-ink-secondary mt-0.5">
        All assigned classes
      </Text>
    </View>
  );
}
