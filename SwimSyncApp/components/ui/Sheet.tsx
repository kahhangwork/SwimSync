import React from "react";
import { Modal, Pressable, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "./Icon";
import Toast from "@/components/Toast";

export function Sheet({
  title,
  sub,
  onClose,
  children,
}: {
  title: string;
  sub?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const { bottom } = useSafeAreaInsets();
  return (
    <Modal visible transparent statusBarTranslucent animationType="none" onRequestClose={onClose}>
      <View className="flex-1 justify-end" accessibilityLabel={title}>
        <Pressable
          testID="sheet-veil"
          accessibilityLabel="Close the sheet"
          onPress={onClose}
          className="absolute left-0 right-0 top-0 bottom-0"
          style={{ backgroundColor: "rgba(6,15,29,0.55)" }}
        />
        <View
          className="w-full max-w-[640px] self-center bg-surface"
          style={{ maxHeight: "92%", borderTopLeftRadius: 18, borderTopRightRadius: 18 }}
        >
          <ScrollView
            contentContainerClassName="px-5 pt-[18px]"
            contentContainerStyle={{ paddingBottom: 24 + bottom }}
            keyboardShouldPersistTaps="handled"
          >
            <View className="mb-3 flex-row items-start gap-3">
              <View className="min-w-0 flex-1">
                <Text accessibilityRole="header" className="text-app-title font-semibold text-ink">
                  {title}
                </Text>
                {sub ? <Text className="mt-[3px] text-app-sub text-ink-secondary">{sub}</Text> : null}
              </View>
              <TouchableOpacity
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Close"
                className="-mr-2.5 -mt-2 h-11 w-11 items-center justify-center"
              >
                <Icon name="close" size={24} color="#0a0a0a" />
              </TouchableOpacity>
            </View>
            {children}
          </ScrollView>
        </View>
        <Toast />
      </View>
    </Modal>
  );
}
