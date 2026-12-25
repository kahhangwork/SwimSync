import React from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { ListRow, RowCard } from "@/components/ui/ListRow";
import type { useCoachSettings } from "../domain/useCoachSettings";

export function Account(p: Pick<ReturnType<typeof useCoachSettings>, "session" | "openGuides" | "confirmLogout">) {
  return (
    <View>
      <Text className="mb-2 mt-[26px] text-app-section font-semibold text-ink">Account</Text>
      <RowCard>
        <ListRow
          icon="lock"
          title="Change password"
          onPress={() => router.push("/(coach)/settings/change-password")}
        />
        <ListRow icon="help" title="Help" onPress={p.openGuides} />
        <ListRow icon="eye" title="Privacy policy" onPress={() => router.push("/privacy")} />
        <ListRow icon="out" title="Sign out" lines={[p.session?.email]} end={null} last onPress={p.confirmLogout} />
      </RowCard>
    </View>
  );
}
