import React from "react";
import { Text, TouchableOpacity } from "react-native";
import { router } from "expo-router";

export function BackLink() {
  return (
    <>
      <TouchableOpacity onPress={() => router.back()} className="mb-6">
        <Text className="py-3 self-start text-body font-medium text-primary">← Back</Text>
      </TouchableOpacity>
    </>
  );
}
