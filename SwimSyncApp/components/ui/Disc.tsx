import React from "react";
import { Text, View } from "react-native";
import { discColours, initialsOf } from "@/lib/classColours";

export function Disc({ name }: { name: string }) {
  const { background, text } = discColours(name);
  return (
    <View
      aria-hidden
      className="h-10 w-10 items-center justify-center rounded-full"
      style={{ backgroundColor: background }}
    >
      <Text className="text-app-sub font-semibold" style={{ color: text }}>{initialsOf(name)}</Text>
    </View>
  );
}
