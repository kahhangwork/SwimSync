import { useCallback } from "react";
import { View } from "react-native";
import { useFocusEffect } from "expo-router";
import { useFamilyPage } from "@/features/family/domain/useFamilyPage";
import { useLessonFilter } from "@/features/family/domain/useLessonFilter";
import { FamilyScreen } from "@/features/family/ui/FamilyScreen";
import { LessonList } from "@/features/family/ui/LessonList";
import { LessonsHead } from "@/features/family/ui/LessonsHead";

export default function LessonsScreen() {
  const page = useFamilyPage();
  const filter = useLessonFilter(page.load.family?.children);
  const { reload, sheets } = page;

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );

  return (
    <FamilyScreen page={page} head={<LessonsHead filter={filter} people={page.load.family?.children ?? []} />}>
      {(family) => (
        <View className="px-5 pt-[18px]">
          <LessonList family={family} past={filter.past} who={filter.who} sheets={sheets} />
        </View>
      )}
    </FamilyScreen>
  );
}
