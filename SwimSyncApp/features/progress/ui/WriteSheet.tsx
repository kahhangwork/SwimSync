import React from "react";
import { Text, TextInput, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import type { WritingBox } from "../types";
import { useWriteUpdate } from "../domain/useWriteUpdate";

const QUESTION = "What has improved, and what's next?";

export function WriteSheet(p: { box: WritingBox; onRefresh: () => Promise<void>; onClose: () => void }) {
  const { child, change, last } = p.box;
  const w = useWriteUpdate(p);
  return (
    <Sheet title={child.name} sub={child.classLines.join(". ")} onClose={w.close}>
      {last ? (
        <View className="mb-4 border-b border-divider pb-3.5">
          <Text className="text-app-sub text-ink-secondary">{last.when}</Text>
          <Text className="text-app-row text-ink">{last.words}</Text>
        </View>
      ) : null}
      <Text className="mb-2 text-app-row font-semibold text-ink">{QUESTION}</Text>
      <TextInput
        value={w.words}
        onChangeText={w.setWords}
        editable={!w.busy}
        multiline
        textAlignVertical="top"
        accessibilityLabel={QUESTION}
        className="h-[132px] rounded-[8px] border border-border-strong bg-surface px-3.5 py-3 text-[16px] leading-[22px] text-ink"
      />
      {w.over > 0 ? (
        <Text className="mt-2 text-app-sub text-status-danger-text">
          Keep it under 1,000 characters. Take out {w.over}.
        </Text>
      ) : null}
      {w.problem ? (
        <Text accessibilityRole="alert" className="mt-2 text-app-sub text-status-danger-text">{w.problem}</Text>
      ) : null}
      <Text className="mb-3 mt-2 text-app-sub text-ink-secondary">{w.note}</Text>
      <Button label={w.busy ? "Saving…" : w.button} disabled={!w.canSend} onPress={w.save} />
      {change ? (
        <Button
          variant="destructive"
          label="Delete"
          disabled={w.busy}
          className="mt-2.5"
          confirm={{ title: "Delete this update?", message: "Delete this update? It can't be brought back.", confirmLabel: "Delete" }}
          onPress={w.remove}
        />
      ) : null}
    </Sheet>
  );
}
