import React from "react";
import { Text } from "react-native";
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
          <Text className="text-body-secondary text-ink-secondary mt-2">
            Classes, students, invoices and your PayNow ID are managed at
            admin.swimsync.sg.
          </Text>
        </Surface>
      )}
    </>
  );
}
