import { Tabs } from "expo-router";
import { useTabScreenOptions, appTabIcon } from "@/components/TabBar";
import { useAppStore } from "@/store/useAppStore";

export default function CoachLayout() {
  const tabScreenOptions = useTabScreenOptions();
  const toMark = useAppStore((s) => s.lessonsToMark);

  return (
    <Tabs screenOptions={tabScreenOptions}>
      <Tabs.Screen
        name="schedule"
        options={{
          title: "Today",
          tabBarIcon: appTabIcon("tick", toMark),
          tabBarAccessibilityLabel: toMark > 0 ? `Today, ${toMark} not marked` : "Today",
        }}
      />
      <Tabs.Screen name="week" options={{ title: "Week", tabBarIcon: appTabIcon("week") }} />
      <Tabs.Screen name="settings" options={{ title: "Me", tabBarIcon: appTabIcon("person") }} />
      <Tabs.Screen name="classes" options={{ title: "Classes", href: null }} />
      <Tabs.Screen name="pay" options={{ title: "My Pay", href: null }} />
    </Tabs>
  );
}
