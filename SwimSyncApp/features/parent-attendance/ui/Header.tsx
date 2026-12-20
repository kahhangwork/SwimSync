import { InfoTip } from "@/components/ui/InfoTip";
import React from "react";
import { View, Text } from "react-native";

export function Header() {
  return (
    <View className="px-5 pt-6 pb-4">
      <View className="flex-row flex-wrap items-center">
        <Text className="text-display font-semibold text-ink">Attendance</Text>
        <InfoTip about="Attendance" text="See upcoming lessons and attendance history for your children." />
      </View>
    </View>
  );
}
