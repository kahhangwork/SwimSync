import { useCallback } from "react";
import { View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useClaims } from "@/features/family/domain/useClaims";
import { useFamilyPage } from "@/features/family/domain/useFamilyPage";
import { useSignupJoinCode } from "@/features/family/domain/useSignupJoinCode";
import { homeView, settingUp } from "@/features/family/domain/homeView";
import { BillCards } from "@/features/family/ui/BillCards";
import { ChildCard } from "@/features/family/ui/ChildCard";
import { FamilyScreen } from "@/features/family/ui/FamilyScreen";
import { ClaimNotes, HomeNotes } from "@/features/family/ui/HomeNotes";
import { HomeTop } from "@/features/family/ui/HomeTop";
import { NewUpdates } from "@/features/family/ui/NewUpdates";
import { SettingUp } from "@/features/family/ui/SettingUp";
import { LinkText, SectionHead } from "@/features/family/ui/bits";

const addChild = () => router.push("/(parent)/home/add-child");
const openChild = (id: string) => router.push(`/(parent)/home/child/${id}`);
const join = () => router.push("/(parent)/home/join-tenant");

export default function ParentHomeScreen() {
  const page = useFamilyPage();
  const { load, reload, sheets, absence, buy } = page;
  const { dismiss } = useClaims(reload);
  useSignupJoinCode(load.session, reload);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );

  return (
    <FamilyScreen page={page}>
      {(family) => {
        const view = homeView(family);
        const starting = settingUp(family, view);
        return (
          <>
            <HomeTop family={family} view={view} sheets={sheets} onAddChild={addChild} onJoin={join} />
            <View className="px-5 pt-[18px]">
              <HomeNotes family={family} absence={absence} sheets={sheets} />
              <ClaimNotes family={family} onDismiss={dismiss} onAddChild={addChild} />
              <BillCards family={family} sheets={sheets} buy={buy} />
              <NewUpdates family={family} onOpen={openChild} />
              {starting ? <SettingUp family={family} child={starting} /> : null}
              {family.children.length > 0 && !(starting && family.children.length === 1) ? (
                <>
                  <SectionHead title="Your children" first={!starting && family.bills.length === 0} afterCards={!starting}>
                    <LinkText icon="plus" label="Add child" onPress={addChild} />
                  </SectionHead>
                  {family.children.map((child) => (
                    <ChildCard
                      key={child.id}
                      family={family}
                      child={child}
                      onPress={() => openChild(child.id)}
                    />
                  ))}
                </>
              ) : null}
              {starting && family.children.length === 1 ? (
                <LinkText icon="plus" label="Add another child" className="mt-2" onPress={addChild} />
              ) : null}
            </View>
          </>
        );
      }}
    </FamilyScreen>
  );
}
