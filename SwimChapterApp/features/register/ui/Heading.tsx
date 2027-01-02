import React from "react";
import { View, Text } from "react-native";
import Logo from "@/components/Logo";

export function Heading() {
  return (
    <>
      <View className="items-center mb-8">
        <Logo size="md" className="mb-3" />
        <Text className="text-display font-semibold text-ink">Create Account</Text>
        <Text className="text-body text-ink-secondary mt-1 text-center">
          Register as a parent to manage your children's swim classes
        </Text>
      </View>
    </>
  );
}
