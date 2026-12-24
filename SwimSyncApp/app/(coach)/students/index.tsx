import { useCallback } from "react";
import { SafeAreaView, ScrollView } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useStudents } from "@/features/progress/domain/useStudents";
import { StudentsList } from "@/features/progress/ui/StudentsList";

const openChild = (id: string) => router.push({ pathname: "/(coach)/students/[id]", params: { id } });

export default function StudentsScreen() {
  const students = useStudents();
  const { reload } = students;

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );

  return (
    <SafeAreaView className="flex-1 bg-ground">
      <ScrollView contentContainerClassName="pb-7" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <StudentsList s={students} onChild={openChild} />
      </ScrollView>
    </SafeAreaView>
  );
}
