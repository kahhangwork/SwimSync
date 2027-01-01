import React from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { Button } from "@/components/ui/Button";
import { NoteBox } from "@/components/ui/NoteBox";
import { usePrivacyNote } from "../domain/usePrivacyNote";

export function PrivacyNote() {
  const { show, saving, error, close } = usePrivacyNote();
  if (!show) return null;
  return (
    <NoteBox tone="info" icon="lock" title="We've updated our privacy policy">
      <Text className="text-app-row text-ink">A different company now runs our website, and we explain the backup copies we keep.</Text>
      {error ? <Text className="mt-1 text-app-row text-status-danger-text">{error}</Text> : null}
      <View className="mt-2 flex-row items-center gap-5">
        <Button label="OK" accessibilityLabel="OK, close the privacy policy note" variant="secondary" className="px-6" disabled={saving} onPress={close} />
        <Button variant="link" label="Read it" onPress={() => router.push("/privacy")} />
      </View>
    </NoteBox>
  );
}
