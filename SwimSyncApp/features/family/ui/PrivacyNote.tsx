import React from "react";
import { Text, TouchableOpacity } from "react-native";
import { router } from "expo-router";
import { Button } from "@/components/ui/Button";
import { NoteBox } from "@/components/ui/NoteBox";
import { usePrivacyNote } from "../domain/usePrivacyNote";

export function PrivacyNote() {
  const { show, saving, error, close } = usePrivacyNote();
  if (!show) return null;
  return (
    <NoteBox tone="info" icon="lock">
      <TouchableOpacity className="min-h-11 justify-center" accessibilityRole="button" activeOpacity={0.8} onPress={() => router.push("/privacy")}>
        <Text className="text-app-row text-ink">
          We&apos;ve updated our privacy policy, <Text className="font-semibold text-primary underline">click here to see details</Text>
        </Text>
      </TouchableOpacity>
      {error ? <Text className="mt-1 text-app-row text-status-danger-text">{error}</Text> : null}
      <Button label="OK" accessibilityLabel="OK, close the privacy policy note" variant="secondary" className="mt-2 self-start px-6" disabled={saving} onPress={close} />
    </NoteBox>
  );
}
