import React from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Timeline } from "@/components/Timeline";
import type { Family } from "../types";
import { useChildProgress } from "../domain/useChildProgress";
import { LinkText, SectionHead } from "./bits";

export function ChildProgress({ family, childId, showing }: { family: Family; childId: string; showing: boolean }) {
  const { status, shown, more, showAll, reload } = useChildProgress(family, childId, showing);
  return (
    <View testID="child-progress">
      <SectionHead title="Progress" />
      {status === "loading" ? (
        <View className="items-start py-2">
          <ActivityIndicator color="#2563eb" accessibilityLabel="Loading progress" />
        </View>
      ) : null}
      {status === "failed" ? (
        <View className="flex-row flex-wrap items-center gap-x-3">
          <Text className="text-app-row text-ink-secondary">Progress could not be loaded.</Text>
          <LinkText label="Try again" onPress={reload} />
        </View>
      ) : null}
      {status === "ready" && shown.length === 0 ? <Text className="text-app-row text-ink-secondary">No updates yet.</Text> : null}
      {shown.length > 0 ? <Timeline entries={shown} /> : null}
      {more ? <LinkText label="Show all" className="mt-2" onPress={showAll} /> : null}
    </View>
  );
}
