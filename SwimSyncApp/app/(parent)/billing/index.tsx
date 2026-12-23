import { useCallback } from "react";
import { View } from "react-native";
import { useFocusEffect } from "expo-router";
import { useFamilyPage } from "@/features/family/domain/useFamilyPage";
import { useOpenFromLink } from "@/features/family/domain/useOpenFromLink";
import { FamilyScreen } from "@/features/family/ui/FamilyScreen";
import { PaymentsBody } from "@/features/family/ui/PaymentsBody";
import { PageHead } from "@/features/family/ui/bits";

export default function PaymentsScreen() {
  const page = useFamilyPage();
  const { reload, sheets, buy } = page;
  useOpenFromLink(page.load.family, sheets.show);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );

  return (
    <FamilyScreen page={page} head={<PageHead title="Payments" />}>
      {(family) => (
        <View className="px-5 pt-[18px]">
          <PaymentsBody family={family} sheets={sheets} buy={buy} />
        </View>
      )}
    </FamilyScreen>
  );
}
