import React from "react";
import { ActivityIndicator, View } from "react-native";
import { NoteBox } from "@/components/ui/NoteBox";
import type { FamilyLoad } from "../domain/useFamily";
import type { Family } from "../types";
import { Press } from "./bits";

export function LoadGate({ load, children }: { load: FamilyLoad; children: (family: Family) => React.ReactNode }) {
  const { family, failed } = load;
  const uncertain = family?.holidaysUnavailable;
  const problem = failed || uncertain ? (
    <View className="px-5 pt-[18px]">
      <NoteBox
        tone="warning"
        title={uncertain && !failed ? "Holiday lessons could not be checked" : family ? "This page may be out of date" : "This page could not be loaded"}
        detail={uncertain ? "Regular classes may be missing. Check holiday bookings with the school before attending." : "Check your connection and try again."}
      />
      <Press look="plain" label="Try again" onPress={load.load} />
    </View>
  ) : null;
  if (!family) {
    return (
      problem ?? (
        <View className="items-center py-24">
          <ActivityIndicator size="large" color="#2563eb" accessibilityLabel="Loading" />
        </View>
      )
    );
  }
  return (
    <>
      {problem}
      {children(family)}
    </>
  );
}
