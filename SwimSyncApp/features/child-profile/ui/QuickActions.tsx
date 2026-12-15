import React from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { Button } from "@/components/ui/Button";

export function QuickActions() {
  return (
    <View className="gap-3">
      <Button
        variant="secondary"
        label="View Attendance History"
        onPress={() => router.push("/(parent)/attendance")}
      />
      <Button
        variant="secondary"
        label="View Invoices"
        onPress={() => router.push("/(parent)/billing")}
      />
    </View>
  );
}
