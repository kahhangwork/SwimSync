import React, { useCallback } from "react";
import { ScrollView, SafeAreaView } from "react-native";
import { useFocusEffect } from "expo-router";
import { useChildProfile } from "@/features/child-profile/domain/useChildProfile";
import { LoadingView } from "@/features/child-profile/ui/LoadingView";
import { NotFoundView } from "@/features/child-profile/ui/NotFoundView";
import { Header } from "@/features/child-profile/ui/Header";
import { ProfileCard } from "@/features/child-profile/ui/ProfileCard";
import { LevelCard } from "@/features/child-profile/ui/LevelCard";
import { ClassAssignmentCard } from "@/features/child-profile/ui/ClassAssignmentCard";
import { BalancesCard } from "@/features/child-profile/ui/BalancesCard";
import { QuickActions } from "@/features/child-profile/ui/QuickActions";

export default function ChildProfileScreen() {
  const { child, coverage, loading, loadChild, age } = useChildProfile();

  useFocusEffect(
    useCallback(() => {
      loadChild();
    }, [loadChild])
  );

  if (loading) {
    return <LoadingView />;
  }

  if (!child) {
    return <NotFoundView />;
  }

  return (
    <SafeAreaView className="flex-1 bg-ground">
      <Header />

      <ScrollView
        contentContainerClassName="px-5 pb-10 gap-3"
        showsVerticalScrollIndicator={false}
      >
        <ProfileCard child={child} age={age} />

        <LevelCard child={child} />

        <ClassAssignmentCard child={child} />

        <BalancesCard child={child} coverage={coverage} />

        <QuickActions />
      </ScrollView>
    </SafeAreaView>
  );
}
