import { InfoTip } from "@/components/ui/InfoTip";
import React from "react";
import { View, Text, TextInput, TouchableOpacity } from "react-native";
import { router } from "expo-router";
import { Surface } from "@/components/ui/Surface";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import { GENDER_OPTIONS } from "../constants";
import type { useEditChild } from "../domain/useEditChild";

type EditChild = ReturnType<typeof useEditChild>;

const LABEL = "text-body font-medium text-ink mb-1.5";
const INPUT = "min-h-11 border border-border-strong rounded-control px-3 text-body text-ink bg-surface";

export function EditForm(p: Pick<EditChild, "name" | "setName" | "dob" | "setDob" | "gender" | "setGender" | "notes" | "setNotes" | "loading" | "handleSave">) {
  const { name, setName, dob, setDob, gender, setGender, notes, setNotes, loading, handleSave } = p;
  return (
    <Surface className="gap-4">
      <View>
        <Text className={LABEL}>
          Full Name <Text className="text-ink-muted">*</Text>
        </Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="e.g. Emma Tan"
          className={INPUT}
          placeholderTextColor="#6b6b6b"
        />
      </View>

      <View>
        <View className="flex-row flex-wrap items-center">
          <Text className={LABEL}>
            Date of Birth <Text className="text-ink-muted">*</Text>
          </Text>
          <InfoTip about="date of birth" text="Your child’s name and birth date help the coach tell children apart." />
        </View>
        <DateField value={dob} onChange={setDob} accessibilityLabel="Date of Birth" />
      </View>

      <View>
        <Text className={LABEL}>
          Gender <Text className="text-ink-muted">*</Text>
        </Text>
        <View className="flex-row gap-2">
          {GENDER_OPTIONS.map((g) => (
            <TouchableOpacity
              key={g}
              onPress={() => setGender(g)}
              accessibilityRole="button"
              accessibilityState={{ selected: gender === g }}
              aria-pressed={gender === g}
              className={`flex-1 min-h-11 rounded-control border items-center justify-center ${
                gender === g ? "bg-selected border-border-strong" : "bg-surface border-border"
              }`}
            >
              <Text
                className={`text-body ${
                  gender === g ? "font-semibold text-ink" : "font-medium text-ink-secondary"
                }`}
              >
                {g}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View>
        <Text className={LABEL}>
          Additional Notes
        </Text>
        <TextInput
          value={notes}
          onChangeText={setNotes}
          placeholder="e.g. afraid of deep water..."
          multiline
          numberOfLines={3}
          textAlignVertical="top"
          className="min-h-[88px] border border-border-strong rounded-control px-3 py-2.5 text-body text-ink bg-surface"
          placeholderTextColor="#6b6b6b"
        />
      </View>

      <Button
        label={loading ? "Saving..." : "Save Changes"}
        onPress={handleSave}
        className="mt-2"
      />
      <Button
        variant="link"
        label="Cancel"
        onPress={() => router.back()}
        className="items-center"
      />
    </Surface>
  );
}
