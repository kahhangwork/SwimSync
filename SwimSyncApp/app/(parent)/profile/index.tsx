import { useCallback } from "react";
import { View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { ReleaseVersion } from "@/components/ReleaseVersion";
import { useFamilyPage } from "@/features/family/domain/useFamilyPage";
import { useOpenLink } from "@/features/family/domain/useOpenLink";
import { useSignOut } from "@/features/family/domain/useSignOut";
import { AccountBody, AccountYou } from "@/features/family/ui/AccountBody";
import { FamilyScreen } from "@/features/family/ui/FamilyScreen";
import { PageHead } from "@/features/family/ui/bits";

export default function AccountScreen() {
  const page = useFamilyPage();
  const { session, askSignOut } = useSignOut();
  const { guides } = useOpenLink();
  const { reload, sheets } = page;

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );

  return (
    <FamilyScreen
      page={page}
      head={<PageHead title={session?.fullName || "Account"} sub={session?.email} />}
      foot={
        <View className="px-5">
          <AccountYou
            onContact={() => router.push("/(parent)/profile/contact")}
            onPassword={() => router.push("/(parent)/profile/change-password")}
            onHelp={guides}
            onPrivacy={() => router.push("/privacy")}
            onSignOut={askSignOut}
          />
          <ReleaseVersion />
        </View>
      }
    >
      {(family) => (
        <View className="px-5 pt-[18px]">
          <AccountBody
            family={family}
            sheets={sheets}
            onChild={(id) => router.push(`/(parent)/home/child/${id}`)}
            onAddChild={() => router.push("/(parent)/profile/add-child")}
            onJoin={() => router.push("/(parent)/profile/join-tenant")}
          />
        </View>
      )}
    </FamilyScreen>
  );
}
