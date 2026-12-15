import React from "react";
import { SafeAreaView, ActivityIndicator } from "react-native";

export default function AttendanceLoading() {
  return (
    <SafeAreaView className="flex-1 bg-ground items-center justify-center">
      <ActivityIndicator size="large" color="#2563eb" />
    </SafeAreaView>
  );
}
