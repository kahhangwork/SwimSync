import { Tabs, router } from "expo-router";
import { useTabScreenOptions, tabIcon } from "@/components/TabBar";
import { useCoachHasPayouts } from "@/lib/useCoachHasPayouts";

export default function CoachLayout() {
  const hasPayouts = useCoachHasPayouts();
  const tabScreenOptions = useTabScreenOptions();

  return (
    <Tabs screenOptions={tabScreenOptions}>
      <Tabs.Screen
        name="schedule"
        options={{
          title: "Schedule",
          tabBarIcon: tabIcon("calendar-outline"),
        }}
      />
      <Tabs.Screen
        name="classes"
        options={{
          title: "Classes",
          tabBarIcon: tabIcon("people-outline"),
        }}
        listeners={({ navigation }) => ({
          tabPress: () => {
            if (navigation.isFocused()) return;

            setTimeout(() => {
              router.replace("/(coach)/classes");
            }, 0);
          },
        })}
      />
      <Tabs.Screen
        name="pay"
        options={{
          title: "My Pay",
          href: hasPayouts ? undefined : null,
          tabBarIcon: tabIcon("wallet-outline"),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: "Settings",
          tabBarIcon: tabIcon("settings-outline"),
        }}
      />
    </Tabs>
  );
}
