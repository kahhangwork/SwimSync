
import { InfoTip } from "@/components/ui/InfoTip";
import React, { useCallback } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  ActivityIndicator,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Surface } from "@/components/ui/Surface";
import { Tag } from "@/components/ui/Tag";
import { useStudentGrades } from "@/features/grade/domain/useStudentGrades";


export default function StudentSkillsScreen() {
  const { loading, student, skills, scale, loadData, summary } = useStudentGrades();

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  if (loading) {
    return (
      <SafeAreaView className="flex-1 bg-ground items-center justify-center">
        <ActivityIndicator size="large" color="#2563eb" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-ground">
      <View className="flex-row items-center px-5 pt-4 pb-3">
        <TouchableOpacity
          onPress={() => router.back()}
          accessibilityLabel="Back"
          className="w-11 h-11 -ml-3 items-center justify-center"
        >
          <Ionicons name="chevron-back" size={24} color="#0a0a0a" />
        </TouchableOpacity>
        <View className="flex-1">
          <Text className="text-display font-semibold text-ink">
            {student?.full_name ?? "Skills"}
          </Text>
          {student?.level_label ? (
            <Text className="text-body-secondary text-ink-secondary">
              {student.level_label}
              {summary.total > 0
                ? ` · ${summary.doneCount} of ${summary.total}${
                    summary.topGradeLabel ? ` at ${summary.topGradeLabel}` : ""
                  }`
                : ""}
            </Text>
          ) : null}
        </View>
      </View>

      <ScrollView className="flex-1 px-5" contentContainerStyle={{ paddingBottom: 32 }}>
        {!student ? (
          <Surface className="items-center py-8">
            <Ionicons name="alert-circle-outline" size={32} color="#6b6b6b" />
            <Text className="text-body text-ink-secondary mt-2">Could not load this child.</Text>
          </Surface>
        ) : !student.level_label ? (
          <Surface className="items-center py-8">
            <Ionicons name="school-outline" size={32} color="#6b6b6b" />
            <Text className="text-body font-semibold text-ink mt-2">No level set</Text>
            <Text className="text-body-secondary text-ink-secondary mt-1 text-center px-4">
              This child has no swimming level yet, so there are no skills to grade.
              An admin sets a level from the Students page.
            </Text>
          </Surface>
        ) : skills.length === 0 ? (
          <Surface className="items-center py-8">
            <Ionicons name="list-outline" size={32} color="#6b6b6b" />
            <Text className="text-body font-semibold text-ink mt-2">
              No skills listed
            </Text>
            <Text className="text-body-secondary text-ink-secondary mt-1 text-center px-4">
              {student.level_label} has no skills yet. An admin adds them from the
              Levels page.
            </Text>
          </Surface>
        ) : (
          <>
            {student.level_note ? (
              <Text className="text-body-secondary italic text-ink-secondary mb-3">{student.level_note}</Text>
            ) : null}
            <View className="flex-row flex-wrap items-center mb-3">
              <Text className="text-body-secondary text-ink-secondary">
                An admin sets the grades{scale.length > 0 ? ` · ${scale.map((g) => g.label).join(" → ")}` : ""}
              </Text>
              <InfoTip about="grades" text="An admin sets the grading scale." />
            </View>
            <View className="gap-2">
              {summary.skills.map((sk, i) => (
                <Surface key={sk.id}>
                  <View className="flex-row items-center gap-3">
                    <Text className="text-body-secondary font-semibold text-ink-muted w-4">{i + 1}</Text>
                    <Text className="text-body text-ink flex-1">{sk.label}</Text>
                    <Tag
                      label={sk.grade ? sk.grade.label : "Not yet graded"}
                      tone={sk.done ? "success" : "neutral"}
                    />
                  </View>
                </Surface>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
