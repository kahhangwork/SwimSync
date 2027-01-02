import React from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { router, useSegments } from "expo-router";
import { Surface } from "@/components/ui/Surface";
import type { useAddChild } from "../domain/useAddChild";
import { joinTenantHref } from "../domain/joinTenantHref";

type AddChild = ReturnType<typeof useAddChild>;

export function TenantPicker(p: Pick<AddChild, "tenants" | "tenantId" | "setTenantId">) {
  const joinHref = joinTenantHref(useSegments());
  const { tenants, tenantId, setTenantId } = p;
  if (!(tenants !== null && tenants.length > 0)) return null;
  return (
    <Surface className="mb-3">
      <Text className="text-body font-medium text-ink mb-1.5">
        Coach or school <Text className="text-ink-muted">*</Text>
      </Text>
      {tenants.length === 1 ? (
        <Text className="text-body text-ink">{tenants[0].display_name}</Text>
      ) : (
        <View className="gap-2">
          {tenants.map((t) => (
            <TouchableOpacity
              key={t.id}
              onPress={() => setTenantId(t.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: tenantId === t.id }}
              aria-pressed={tenantId === t.id}
              className={`min-h-11 justify-center px-3 rounded-control border ${
                tenantId === t.id ? "bg-selected border-border-strong" : "bg-surface border-border"
              }`}
            >
              <Text
                className={`text-body ${
                  tenantId === t.id ? "font-semibold text-ink" : "font-medium text-ink-secondary"
                }`}
              >
                {t.display_name}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      <TouchableOpacity
        onPress={() => router.push(joinHref)}
        className="mt-1 min-h-11 justify-center self-start"
      >
        <Text className="text-body font-semibold text-primary">
          + Add another coach or school
        </Text>
      </TouchableOpacity>
    </Surface>
  );
}
