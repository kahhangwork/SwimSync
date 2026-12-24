import React, { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { Disc } from "@/components/ui/Disc";
import { ListRow } from "@/components/ui/ListRow";
import { Sheet } from "@/components/ui/Sheet";
import type { CoachChild } from "../types";
import { childrenMatching } from "../domain/useCoachWeek";
import { formatTime } from "../domain/scheduleFormat";

const dayWord = (day: string) => day.charAt(0).toUpperCase() + day.slice(1, 3);

export function FindChildSheet(p: { people: CoachChild[]; failed: boolean; onChild: (id: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const found = p.failed ? [] : childrenMatching(p.people, query);
  return (
    <Sheet title="Find a child" onClose={p.onClose}>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Child's name"
        placeholderTextColor="#636363"
        accessibilityLabel="Child's name"
        autoCorrect={false}
        className="mb-2 h-[46px] rounded-[8px] border border-border-strong bg-surface px-3.5 text-[16px] text-ink"
      />
      <View className="min-h-[360px]">
        {found.map((c, i) => (
          <ListRow
            key={c.id}
            lead={<Disc name={c.name} />}
            title={c.name}
            strong
            lines={c.classes.map((x) => `${x.title}, ${dayWord(x.dayOfWeek)} ${formatTime(x.startTime)}`)}
            last={i === found.length - 1}
            onPress={() => p.onChild(c.id)}
          />
        ))}
        {found.length === 0 ? (
          <Text className="py-3.5 text-app-row font-semibold text-ink">
            {p.failed ? "Your children could not be loaded. Close this and try again." : query.trim() ? `No one matches "${query.trim()}"` : "No children in your classes yet"}
          </Text>
        ) : null}
      </View>
    </Sheet>
  );
}
