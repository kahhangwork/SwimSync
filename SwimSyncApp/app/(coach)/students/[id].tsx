import { SafeAreaView, Text } from "react-native";

export default function StudentScreen() {
  return (
    <SafeAreaView className="flex-1 bg-ground">
      <Text accessibilityRole="header" className="px-5 pt-4 text-app-title font-semibold text-ink">Student</Text>
    </SafeAreaView>
  );
}
