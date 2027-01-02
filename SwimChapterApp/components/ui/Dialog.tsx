import React from "react";
import { Modal, Pressable, ScrollView, Text, TouchableOpacity, View } from "react-native";

const BUTTON = "min-h-[46px] items-center justify-center rounded-[8px] px-4";

export function Dialog(p: {
  title: string;
  yes: string;
  no?: string;
  busy?: boolean;
  onYes: () => void;
  onNo: () => void;
  children?: React.ReactNode;
}) {
  const { title, yes, no = "Go back", busy = false, onYes, onNo, children } = p;
  return (
    <Modal visible transparent animationType="none" onRequestClose={onNo}>
      <View className="flex-1 items-center justify-center p-5" accessibilityLabel={title}>
        <Pressable
          onPress={busy ? undefined : onNo}
          accessibilityLabel="Close"
          className="absolute left-0 right-0 top-0 bottom-0"
          style={{ backgroundColor: "rgba(6,15,29,0.55)" }}
        />
        <View className="w-full max-w-[440px] rounded-[14px] bg-surface p-5" style={{ maxHeight: "90%" }}>
          <Text accessibilityRole="header" className="text-[18px] font-semibold leading-[26px] text-ink">{title}</Text>
          <ScrollView className="mb-[18px] mt-2" style={{ flexGrow: 0 }}>{children}</ScrollView>
          <TouchableOpacity
            onPress={onYes}
            disabled={busy}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            className={`${BUTTON} ${busy ? "bg-selected" : "bg-primary"}`}
          >
            <Text className={`text-app-row font-semibold ${busy ? "text-ink-secondary" : "text-white"}`}>{busy ? "Saving…" : yes}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={onNo}
            disabled={busy}
            accessibilityRole="button"
            className={`${BUTTON} mt-2.5 border border-border-strong bg-surface`}
          >
            <Text className="text-app-row font-semibold text-ink">{no}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
