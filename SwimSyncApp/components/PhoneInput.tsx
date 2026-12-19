import React from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { usePhoneInput } from "@/lib/usePhoneInput";

export function PhoneInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (s: string) => void;
  placeholder: string;
}) {
  const p = usePhoneInput(value, onChange);
  const close = () => p.toggle(false);
  return (
    <View className="flex-row items-center rounded-control border border-border-strong bg-surface">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={"Calling code, " + p.country.name + " " + p.country.prefix}
        onPress={() => p.toggle(true)}
        className="min-h-11 justify-center border-r border-border px-3"
      >
        <Text className="text-body text-ink">
          {p.country.flag} {p.country.prefix} ▾
        </Text>
      </Pressable>
      <TextInput
        accessibilityLabel="Phone number"
        value={p.text} onBlur={p.format}
        onChangeText={(text) => p.update(text)}
        placeholder={p.country.code === "SG" ? placeholder : "Phone number"}
        placeholderTextColor="#6b6b6b"
        keyboardType="phone-pad"
        className="min-h-11 flex-1 px-3 text-body text-ink"
      />
      <Modal visible={p.open} transparent animationType="slide" onRequestClose={close}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          className="flex-1 justify-end bg-black/40"
        >
          <Pressable accessibilityLabel="Dismiss" className="flex-1" onPress={close} />
          <View className="max-h-[75%] rounded-t-2xl bg-surface px-5 pb-8 pt-3">
            <View className="flex-row items-center justify-between">
              <Text className="text-headline font-semibold text-ink">Choose country or region</Text>
              <Pressable accessibilityRole="button" onPress={close} className="min-h-11 justify-center px-2">
                <Text className="text-body text-primary">Close</Text>
              </Pressable>
            </View>
            <TextInput
              accessibilityLabel="Search country or code"
              value={p.query}
              onChangeText={p.search}
              placeholder="Search country or code"
              className="mb-2 min-h-11 rounded-control border border-border-strong px-3 text-body text-ink"
            />
            <FlatList
              data={p.options}
              keyExtractor={(c) => c.code}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={<Text className="text-body text-ink">No matching countries</Text>}
              renderItem={({ item: c }) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: p.country === c }}
                  aria-pressed={p.country === c}
                  onPress={() => p.choose(c)}
                  className="min-h-11 flex-row items-center gap-2 py-2"
                >
                  <Text className="flex-1 text-body text-ink">
                    {c.flag} {c.name}
                  </Text>
                  <Text className="text-body font-medium text-primary">
                    {c.prefix}
                    {p.country === c ? "  ✓" : ""}
                  </Text>
                </Pressable>
              )}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
