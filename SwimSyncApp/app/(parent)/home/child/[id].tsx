import { useCallback, useState } from "react";
import { View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { NoteBox } from "@/components/ui/NoteBox";
import { useFamilyPage } from "@/features/family/domain/useFamilyPage";
import { freshAsk } from "@/features/family/domain/useLessonFilter";
import { BackLink, ChildBody, ChildHead } from "@/features/family/ui/ChildPage";
import { FamilyScreen } from "@/features/family/ui/FamilyScreen";

const goBack = () => (router.canGoBack() ? router.back() : router.replace("/(parent)/home"));

export default function ChildScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const page = useFamilyPage();
  const { reload, sheets } = page;
  const child = page.load.family?.children.find((c) => c.id === id);

  const [showing, setShowing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setShowing(true);
      void reload();
      return () => setShowing(false);
    }, [reload])
  );

  return (
    <FamilyScreen
      page={page}
      head={
        child ? (
          <ChildHead child={child} onBack={goBack} onEdit={() => router.push({ pathname: "/(parent)/home/edit-child", params: { id } })} />
        ) : (
          <BackLink onBack={goBack} />
        )
      }
    >
      {(family) => (
        <View className="px-5 pt-[18px]">
          {child ? (
            <ChildBody
              family={family}
              child={child}
              showing={showing}
              sheets={sheets}
              onSeeAll={(seg) => router.push({ pathname: "/(parent)/attendance", params: { who: id, seg, at: freshAsk() } })}
            />
          ) : (
            <NoteBox tone="warning" title="This child could not be found" detail="Go back and open them again." />
          )}
        </View>
      )}
    </FamilyScreen>
  );
}
