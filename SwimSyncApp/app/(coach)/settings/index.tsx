import { useCallback } from "react";
import { SafeAreaView, ScrollView, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { ReleaseVersion } from "@/components/ReleaseVersion";
import { useCoachSettings } from "@/features/coach-settings/domain/useCoachSettings";
import { useMyPay } from "@/features/coach-settings/domain/useMyPay";
import { Account } from "@/features/coach-settings/ui/Account";
import { MyPay } from "@/features/coach-settings/ui/MyPay";
import { YourSchool } from "@/features/coach-settings/ui/YourSchool";

export default function MeScreen() {
  const settings = useCoachSettings();
  const pay = useMyPay();
  const { loadCoach } = settings;
  const { loadData } = pay;

  useFocusEffect(
    useCallback(() => {
      void loadCoach();
      void loadData();
    }, [loadCoach, loadData])
  );

  return (
    <SafeAreaView className="flex-1 bg-ground">
      <ScrollView contentContainerClassName="pb-7" showsVerticalScrollIndicator={false}>
        <View className="px-5 pb-1 pt-6">
          <Text accessibilityRole="header" className="text-app-title font-semibold text-ink">
            {settings.session?.fullName || "Coach"}
          </Text>
          <Text className="text-app-sub text-ink-secondary">{settings.schoolName ?? " "}</Text>
        </View>
        <View className="px-5 pt-[18px]">
          <MyPay myPayouts={pay.myPayouts} breakdowns={pay.breakdowns} rates={pay.rates} failed={pay.failed} linesFailed={pay.linesFailed} />
          <YourSchool s={settings} />
          <Account session={settings.session} openGuides={settings.openGuides} confirmLogout={settings.confirmLogout} />
          <ReleaseVersion />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
