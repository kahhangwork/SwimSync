import { useCallback } from "react";
import { ScrollView } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Screen } from "@/components/ui/Screen";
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
    <Screen>
      <ScrollView contentContainerClassName="pb-7" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <StudentsList s={students} onChild={openChild} />
      </ScrollView>
    </Screen>
  );
}
