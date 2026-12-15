import React from "react";
import { router } from "expo-router";
import { Surface } from "@/components/ui/Surface";
import { MenuItem } from "./MenuItem";

export function MenuCard() {
  return (
    <>
      <Surface className="mb-4 py-1">
        <MenuItem
          icon="lock-closed-outline"
          label="Change Password"
          onPress={() => router.push("/(coach)/settings/change-password")}
          last
        />
      </Surface>
    </>
  );
}
