import React from "react";
import { Text } from "react-native";
import { Link } from "expo-router";
import { useAppStore } from "@/store/useAppStore";

export function Footer() {
  const signedIn = useAppStore((st) => st.session) !== null;
  return (
    <>
      <Text className="text-center text-body-secondary text-ink-secondary">
        Prefer a different package?
      </Text>
      <Link
        href={signedIn ? "/(parent)/billing" : "/(auth)/login"}
        className="self-center py-3 text-body font-semibold text-primary text-center"
      >
        Sign in to choose another in Payments
      </Link>
      <Text className="text-center text-label text-ink-muted mt-2">
        SwimChapter · Swim attendance & billing
      </Text>
    </>
  );
}
