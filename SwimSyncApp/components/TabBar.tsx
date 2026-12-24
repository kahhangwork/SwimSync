import { useMemo } from "react";
import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Icon, type IconName } from "@/components/ui/Icon";
import type { BottomTabNavigationOptions } from "expo-router/tabs";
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

function CountDot({ count, color }: { count: number; color: string }) {
  return (
    <View
      style={{ position: "absolute", top: 0, left: 18, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: color }}
    >
      <Text style={{ fontSize: 12, lineHeight: 18, fontWeight: "600", color: "#ffffff", textAlign: "center" }}>{count}</Text>
    </View>
  );
}

export function appTabIcon(name: IconName, count = 0, countColor = "#b91c1c") {
  return ({ focused }: { focused: boolean }) => (
    <View style={{ alignItems: "center" }}>
      {focused && (
        <View
          style={{
            position: "absolute",
            top: -9,
            width: 36,
            height: 3,
            borderBottomLeftRadius: 3,
            borderBottomRightRadius: 3,
            backgroundColor: LANE_BLUE,
          }}
        />
      )}
      <Icon name={name} color={focused ? LANE_BLUE : INK_SECONDARY} />
      {count > 0 ? <CountDot count={count} color={countColor} /> : null}
    </View>
  );
}

export function tabIcon(name: keyof typeof Ionicons.glyphMap) {
  return ({ focused }: { focused: boolean }) => (
    <View style={{ alignItems: "center" }}>
      {focused && (
        <View
          style={{ position: "absolute", top: -8, width: 24, height: 2, borderRadius: 1, backgroundColor: LANE_BLUE }}
        />
      )}
      <Ionicons name={name} size={22} color={focused ? INK : INK_SECONDARY} />
    </View>
  );
}
