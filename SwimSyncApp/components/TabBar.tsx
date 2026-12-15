import { useMemo } from "react";
import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { BottomTabNavigationOptions } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const INK = "#0a0a0a";
const INK_SECONDARY = "#525252";
const LANE_BLUE = "#2563eb";
const BORDER = "#e5e5e5";

export function useTabScreenOptions(): BottomTabNavigationOptions {
  const bottom = useSafeAreaInsets().bottom;
  return useMemo(() => ({
    headerShown: false,
    tabBarActiveTintColor: INK,
    tabBarInactiveTintColor: INK_SECONDARY,
    tabBarStyle: {
      backgroundColor: "#ffffff",
      borderTopColor: BORDER,
      borderTopWidth: 1,
      height: 64 + bottom,
      paddingBottom: bottom,
    },
    tabBarLabel: ({ focused, color, children }) => (
      <Text style={{ fontSize: 12, lineHeight: 16, fontWeight: focused ? "600" : "500", color }}>
        {children}
      </Text>
    ),
  }), [bottom]);
}

export function tabIcon(name: keyof typeof Ionicons.glyphMap) {
  return ({ focused, color }: { focused: boolean; color: string }) => (
    <View style={{ alignItems: "center" }}>
      {focused && (
        <View
          style={{ position: "absolute", top: -8, width: 24, height: 2, borderRadius: 1, backgroundColor: LANE_BLUE }}
        />
      )}
      <Ionicons name={name} size={22} color={color} />
    </View>
  );
}
