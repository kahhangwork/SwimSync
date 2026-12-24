import { useCallback } from "react";
import { SafeAreaView, ScrollView, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Button } from "@/components/ui/Button";
import { useStudentPage } from "@/features/progress/domain/useStudentPage";
import { StudentBody, StudentsLink } from "@/features/progress/ui/StudentBody";
import { WriteSheet } from "@/features/progress/ui/WriteSheet";

const backToStudents = () => router.dismissTo("/(coach)/students");

export default function StudentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const page = useStudentPage(id);
  const { reload } = page;

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );

  return (
    <SafeAreaView className="flex-1 bg-ground">
      <ScrollView className="flex-1" contentContainerClassName="px-5 pb-7" showsVerticalScrollIndicator={false}>
        <StudentsLink onBack={backToStudents} />
        <StudentBody page={page} />
      </ScrollView>
      {page.child?.canWrite ? (
        <View className="border-t border-border bg-surface px-5 py-3">
          <Button label="Write update" disabled={page.settling} onPress={page.write} />
        </View>
      ) : null}
      {page.writing ? <WriteSheet box={page.writing} onRefresh={page.refresh} onClose={page.closeWriting} /> : null}
    </SafeAreaView>
  );
}
