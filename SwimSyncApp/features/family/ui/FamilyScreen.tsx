import React from "react";
import { ScrollView } from "react-native";
import { Screen } from "@/components/ui/Screen";
import type { Family } from "../types";
import type { FamilyPage } from "../domain/useFamilyPage";
import { FamilySheets } from "./FamilySheets";
import { LoadGate } from "./LoadGate";

export function FamilyScreen(p: { page: FamilyPage; head?: React.ReactNode; foot?: React.ReactNode; children: (family: Family) => React.ReactNode }) {
  const { page, head, foot, children } = p;
  return (
    <Screen>
      <ScrollView contentContainerClassName="pb-7" showsVerticalScrollIndicator={false}>
        {head}
        <LoadGate load={page.load}>{children}</LoadGate>
        {foot}
      </ScrollView>
      {page.load.family ? <FamilySheets family={page.load.family} {...page} /> : null}
    </Screen>
  );
}
