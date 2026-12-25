import React from "react";
import { Platform, ScrollView, Text } from "react-native";
import { router } from "expo-router";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Screen } from "@/components/ui/Screen";
import { formatSgStamp } from "@/lib/lessonDates";
import { PRIVACY_VERSION } from "../constants";
import { POLICY } from "../policy";

function back() {
  if (router.canGoBack()) router.back();
  else if (Platform.OS === "web") window.location.assign("/");
  else router.replace("/");
}

export function PolicyPage() {
  return (
    <Screen>
      <ScrollView contentContainerClassName="px-5 pt-3 pb-10 max-w-xl w-full mx-auto">
        <Button variant="link" label="Back" icon={<Icon name="back" size={18} color="#2563eb" />} className="mb-2 items-center self-start" onPress={back} />
        <Text accessibilityRole="header" className="text-app-title font-semibold text-ink">Privacy policy</Text>
        <Text className="mb-5 mt-1 text-app-sub text-ink-secondary">
          {formatSgStamp(`${PRIVACY_VERSION}T00:00:00+08:00`, { day: "numeric", month: "short", year: "numeric" })}
        </Text>
        {POLICY.map((block, i) =>
          block.kind === "heading" ? (
            <Text key={i} accessibilityRole="header" className="mb-2 mt-4 text-app-section font-semibold text-ink">{block.text}</Text>
          ) : (
            <Text key={i} selectable className="mb-3 text-app-row text-ink">{block.text}</Text>
          )
        )}
      </ScrollView>
    </Screen>
  );
}
