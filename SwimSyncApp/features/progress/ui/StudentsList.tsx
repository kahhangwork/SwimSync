import React from "react";
import { ActivityIndicator, Text, TextInput, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Disc } from "@/components/ui/Disc";
import { Icon } from "@/components/ui/Icon";
import { ListRow, RowCard } from "@/components/ui/ListRow";
import { NoteBox } from "@/components/ui/NoteBox";
import { Tag } from "@/components/ui/Tag";
import type { ProgressChild } from "../types";
import { childCount } from "../domain/children";
import type { Students } from "../domain/useStudents";

function Rows({ people, onChild }: { people: ProgressChild[]; onChild: (id: string) => void }) {
  return (
    <RowCard>
      {people.map((c, i) => (
        <ListRow
          key={c.id}
          lead={<Disc name={c.name} />}
          title={c.name}
          strong
          lines={c.late ? [...c.classLines, c.lastUpdate] : c.classLines}
          end={c.late ? <Tag label={c.late.label} tone={c.late.tone} className="self-center" /> : undefined}
          last={i === people.length - 1}
          onPress={() => onChild(c.id)}
        />
      ))}
    </RowCard>
  );
}

function Section({ title, people, onChild }: { title: string; people: ProgressChild[]; onChild: (id: string) => void }) {
  if (people.length === 0) return null;
  return (
    <View className="mb-[18px]">
      <View className="mb-2 flex-row items-center justify-between gap-3">
        <Text accessibilityRole="header" className="text-app-section font-semibold text-ink">{title}</Text>
        <Text className="text-app-sub text-ink-secondary">{childCount(people.length)}</Text>
      </View>
      <Rows people={people} onChild={onChild} />
    </View>
  );
}

function Search({ query, onQuery }: { query: string; onQuery: (words: string) => void }) {
  return (
    <View className="mb-3">
      <TextInput
        value={query}
        onChangeText={onQuery}
        placeholder="Find a child"
        placeholderTextColor="#636363"
        accessibilityLabel="Find a child"
        autoCorrect={false}
        className="h-[46px] rounded-[8px] border border-border-strong bg-surface pl-11 pr-3.5 text-[16px] text-ink"
      />
      <View pointerEvents="none" className="absolute bottom-0 left-3.5 top-0 justify-center">
        <Icon name="find" size={18} color="#525252" />
      </View>
    </View>
  );
}

function Found({ s, onChild }: { s: Students; onChild: (id: string) => void }) {
  if (s.status === "loading") {
    return (
      <View className="items-center py-16">
        <ActivityIndicator size="large" color="#2563eb" accessibilityLabel="Loading" />
      </View>
    );
  }
  if (s.status === "failed") {
    return (
      <>
        <NoteBox tone="warning" title="Your children could not be loaded" detail="Check your connection and try again." />
        <Button variant="secondary" label="Try again" onPress={s.reload} />
      </>
    );
  }
  if (s.nobody) return <Text className="py-3.5 text-app-row font-semibold text-ink">{s.nobody}</Text>;
  if (!s.split) return <Rows people={s.others} onChild={onChild} />;
  return (
    <>
      <Section title="Update due" people={s.due} onChild={onChild} />
      <Section title="Everyone else" people={s.others} onChild={onChild} />
    </>
  );
}

export function StudentsList({ s, onChild }: { s: Students; onChild: (id: string) => void }) {
  return (
    <View className="px-5 pt-6">
      <Text accessibilityRole="header" className="mb-3 text-app-title font-semibold text-ink">Students</Text>
      <Search query={s.query} onQuery={s.setQuery} />
      <Found s={s} onChild={onChild} />
    </View>
  );
}
