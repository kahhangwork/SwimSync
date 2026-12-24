import { Tabs } from "expo-router";
import { useTabScreenOptions, appTabIcon } from "@/components/TabBar";
import { useAppStore } from "@/store/useAppStore";

export default function ParentLayout() {
  const tabScreenOptions = useTabScreenOptions();
  const toPay = useAppStore((s) => s.paymentsDue);
  return (
    <Tabs screenOptions={tabScreenOptions}>
      <Tabs.Screen name="home" options={{ title: "Home", tabBarIcon: appTabIcon("home") }} />
      <Tabs.Screen name="attendance" options={{ title: "Lessons", tabBarIcon: appTabIcon("week") }} />
      <Tabs.Screen
        name="billing"
        options={{
          title: "Payments",
          tabBarIcon: appTabIcon("card", toPay, "#92400e"),
          tabBarAccessibilityLabel: toPay > 0 ? `Payments, ${toPay} to pay` : "Payments",
        }}
      />
      <Tabs.Screen name="profile" options={{ title: "Account", tabBarIcon: appTabIcon("person") }} />
    </Tabs>
  );
}
