import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import Logo from "./Logo";
import { Button } from "./ui/Button";
import { CheckRow } from "./ui/CheckRow";
import { Screen } from "./ui/Screen";
import { Surface } from "./ui/Surface";

const POINTS: { title: string; text: string }[] = [
  {
    title: "What we hold",
    text: "Your contact details and home address. Your child's name, date of birth, gender, notes, classes, attendance, progress and bills.",
  },
  { title: "Who sees it", text: "Staff at your swim school. We don't show adverts or sell your information." },
  { title: "How long", text: "As long as you have an account. Bills and attendance marks stay for seven years." },
  { title: "Your choice", text: "You can ask us to show, correct or delete your information." },
];

export function AcceptPolicy(p: {
  title: string;
  saving?: boolean;
  error?: string | null;
  onAccept: () => void;
  leave?: { label: string; onPress: () => void };
}) {
  const [accepted, setAccepted] = useState(false);
  return (
    <Screen>
      <ScrollView contentContainerClassName="px-5 pt-6 pb-8 max-w-xl w-full mx-auto">
        <Logo size="sm" className="mb-3" />
        <Text accessibilityRole="header" className="text-app-title font-semibold text-ink">{p.title}</Text>
        <Text className="mb-5 mt-1 text-app-row text-ink-secondary">Please read our privacy policy.</Text>
        <Surface className="mb-4">
          {POINTS.map((point, i) => (
            <View key={point.title} className={i ? "mt-3.5 border-t border-divider pt-3.5" : ""}>
              <Text className="text-app-row font-semibold text-ink">{point.title}</Text>
              <Text className="mt-0.5 text-app-row text-ink-secondary">{point.text}</Text>
            </View>
          ))}
          <View className="mt-3.5 border-t border-divider pt-1.5">
            <Button variant="link" label="Read the full privacy policy" className="self-start" onPress={() => router.push("/privacy")} />
          </View>
        </Surface>
        <CheckRow
          checked={accepted}
          title="I accept the privacy policy, and I'm the parent or guardian of any child I add."
          disabled={p.saving}
          onPress={() => setAccepted(!accepted)}
        />
        {p.error ? <Text className="mb-3 text-app-row text-status-danger-text">{p.error}</Text> : null}
        <Button label={p.saving ? "Saving..." : "Continue"} disabled={!accepted || p.saving} onPress={p.onAccept} />
        {accepted ? null : <Text className="mt-2 text-center text-app-sub text-ink-secondary">Tick the box to continue</Text>}
        {p.leave ? <Button variant="link" label={p.leave.label} className="mt-2 items-center" onPress={p.leave.onPress} /> : null}
      </ScrollView>
    </Screen>
  );
}
