import React from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { router } from "expo-router";

export function SignInLink() {
  return (
    <>
      <View className="flex-row justify-center items-center mt-4">
        <Text className="text-body text-ink-secondary">Already have an account? </Text>
        <TouchableOpacity onPress={() => router.replace("/(auth)/login")}>
          <Text className="py-3 text-body font-semibold text-primary">Sign In</Text>
        </TouchableOpacity>
      </View>
    </>
  );
}
