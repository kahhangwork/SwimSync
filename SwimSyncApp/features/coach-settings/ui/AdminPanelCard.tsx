import { InfoTip } from "@/components/ui/InfoTip";
import React from "react";
import { Text, View } from "react-native";
import { Surface } from "@/components/ui/Surface";
import { MenuItem } from "./MenuItem";
import type { useCoachSettings } from "../domain/useCoachSettings";

type Settings = ReturnType<typeof useCoachSettings>;

export function AdminPanelCard(p: Pick<Settings, "isAdmin" | "openAdminPanel">) {
  const { isAdmin, openAdminPanel } = p;
  return (
    <>
      {isAdmin && (
        <Surface className="mb-4">
          <MenuItem
            icon="desktop-outline"
            label="Open admin panel"
            onPress={openAdminPanel}
            last
          />
          <View className="flex-row flex-wrap items-center">
            <Text className="text-body-secondary text-ink-secondary">admin.swimsync.sg</Text>
            <InfoTip about="the admin panel" text="Manage classes, students, invoices and your PayNow ID in the admin panel." />
          </View>
        </Surface>
      )}
    </>
  );
}
