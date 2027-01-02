import React, { useRef, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View, type HostInstance } from "react-native";
import { Ionicons } from "@expo/vector-icons";

export function InfoTip({ about, text }: { about: string; text: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HostInstance>(null);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <>
      <Pressable
        ref={trigger}
        accessibilityRole="button"
        accessibilityLabel={`About ${about}`}
        accessibilityState={{ expanded: open }}
        onPress={e => { e?.stopPropagation(); setOpen(true); }}
        className="min-h-11 min-w-11 items-center justify-center"
      >
        <Ionicons name="information-circle-outline" size={20} color="#2563eb" />
      </Pressable>
      {open && (
        <Modal visible transparent onRequestClose={close}>
          <View accessibilityViewIsModal className="flex-1 items-center justify-center px-4">
            <Pressable
              accessibilityLabel="Dismiss help"
              accessibilityRole="button"
              onPress={close}
              className="absolute inset-0 bg-black/30"
            />
            <View className="max-h-[75%] w-full max-w-sm rounded-card border border-border bg-surface px-4 pb-4">
              <View className="flex-row items-center justify-between">
                <Text accessibilityRole="header" className="flex-1 text-headline font-semibold text-ink">About {about}</Text>
                <Pressable accessibilityLabel="Close help" accessibilityRole="button" onPress={close} className="min-h-11 min-w-11 justify-center">
                  <Text className="text-body text-primary">Close</Text>
                </Pressable>
              </View>
              <ScrollView className="shrink">
                <Text className="text-body text-ink-secondary">{text}</Text>
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}
