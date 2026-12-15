import React from "react";
import { View, Text, Pressable } from "react-native";
import { router } from "expo-router";
import { Surface } from "@/components/ui/Surface";
import { formatSgDate, ageFromDob } from "@/lib/lessonDates";
import type { Student } from "@/features/roster/types";

export function StudentList(p: {
  id: string;
  students: Student[];
  duplicateNames: Set<string>;
  removingId: string | null;
  handleRemove: (student: Student) => void;
  openLevelFor: string | null;
  setOpenLevelFor: (id: string | null) => void;
}) {
  const { id, students, duplicateNames, removingId, handleRemove, openLevelFor, setOpenLevelFor } = p;
  return (
    <>
        <View className="flex-row items-center justify-between mb-3">
          <Text className="text-headline font-semibold text-ink">
            Students ({students.length})
          </Text>
        </View>

        <View className="gap-2 mb-6">
          {students.length === 0 ? (
            <Surface className="items-center py-6">
              <Text className="text-body font-semibold text-ink">No students enrolled</Text>
              <Text className="text-body-secondary text-ink-secondary mt-1 text-center">
                Assign students to this class first.
              </Text>
            </Surface>
          ) : (
            students.map((student) => (
              <Surface key={student.id}>
               <View className="flex-row items-center gap-3">
                <View className="flex-1">
                  <Text className="text-body font-semibold text-ink">
                    {student.full_name}
                  </Text>
                  {(() => {
                    const age = ageFromDob(student.date_of_birth);
                    const ambiguous = duplicateNames.has(
                      student.full_name.trim().toLowerCase()
                    );
                    if (age === null && !ambiguous && !student.level_label) return null;
                    return (
                      <Text className="text-body-secondary text-ink-secondary mt-0.5">
                        {student.level_label ? `${student.level_label} · ` : ""}
                        {age !== null ? `Age ${age}` : "Age unknown"}
                        {ambiguous && student.date_of_birth
                          ? ` · born ${formatSgDate(student.date_of_birth, {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}`
                          : ""}
                      </Text>
                    );
                  })()}
                </View>
                <Pressable
                  onPress={() =>
                    router.push(
                      `/(coach)/classes/${id}/grade?studentId=${student.id}`
                    )
                  }
                  className="min-h-11 px-3 justify-center rounded-control border border-border-strong bg-surface"
                >
                  <Text className="text-body-secondary font-semibold text-ink">Skills</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleRemove(student)}
                  disabled={removingId === student.id}
                  className="min-h-11 px-3 justify-center rounded-control border border-border-strong bg-surface"
                >
                  <Text className="text-body-secondary font-semibold text-status-danger-text">
                    {removingId === student.id ? "Removing…" : "Remove"}
                  </Text>
                </Pressable>
               </View>

                {student.level_label &&
                (student.level_skills.length > 0 || student.level_note) ? (
                  <Pressable
                    onPress={() =>
                      setOpenLevelFor(
                        openLevelFor === student.id ? null : student.id
                      )
                    }
                    className="mt-2 pt-2 min-h-11 justify-center border-t border-divider"
                  >
                    <Text className="text-body-secondary font-medium text-primary">
                      {openLevelFor === student.id ? "Hide" : "What"}{" "}
                      {student.level_label} {openLevelFor === student.id ? "" : "covers"}
                    </Text>
                  </Pressable>
                ) : null}

                {openLevelFor === student.id ? (
                  <View className="mt-2 gap-1.5">
                    {student.level_note ? (
                      <Text className="text-body-secondary italic text-ink-secondary mb-1">
                        {student.level_note}
                      </Text>
                    ) : null}
                    {student.level_skills.map((skill, i) => (
                      <View key={`${skill}-${i}`} className="flex-row gap-2">
                        <Text className="text-body-secondary text-ink-muted font-semibold w-4">
                          {i + 1}
                        </Text>
                        <Text className="text-body-secondary text-ink flex-1">{skill}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </Surface>
            ))
          )}
        </View>

    </>
  );
}
