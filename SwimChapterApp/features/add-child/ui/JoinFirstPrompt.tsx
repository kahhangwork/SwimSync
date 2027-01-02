import React from "react";
import { Text } from "react-native";
import { router, useSegments } from "expo-router";
import { Surface } from "@/components/ui/Surface";
import { Button } from "@/components/ui/Button";
import type { useAddChild } from "../domain/useAddChild";
import { joinTenantHref } from "../domain/joinTenantHref";

type AddChild = ReturnType<typeof useAddChild>;

export function JoinFirstPrompt(p: Pick<AddChild, "tenants">) {
  const joinHref = joinTenantHref(useSegments());
  const { tenants } = p;
  if (!(tenants !== null && tenants.length === 0)) return null;
  return (
    <Surface className="mb-3">
      <Text className="text-headline font-semibold text-ink">
        Join your coach first
      </Text>
      <Text className="mt-1 text-body text-ink-secondary">
        Your coach or swim school will give you a join code. You&rsquo;ll
        need it before you can add a child.
      </Text>
      <Button
        label="Enter a join code"
        onPress={() => router.push(joinHref)}
        className="mt-4"
      />
    </Surface>
  );
}
