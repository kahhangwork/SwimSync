import React from "react";
import { Text, View } from "react-native";
import { Link } from "expo-router";
import Logo from "@/components/Logo";

export function NotFoundView() {
  return (
    <>
      <View className="flex-1 bg-ground items-center justify-center px-5">
        <Logo size="lg" className="mb-4" />
        <Text className="text-display font-semibold text-ink mb-2">
          Package not found
        </Text>
        <Text className="text-body text-ink-secondary text-center max-w-sm">
          This link is not valid. Please check with your swim school for a new
          link.
        </Text>
        <Link
          href="/(auth)/login"
          replace
          className="mt-4 py-3 text-body font-semibold text-primary"
        >
          Sign in to SwimChapter
        </Link>
      </View>
    </>
  );
}
