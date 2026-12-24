import React from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Icon } from "@/components/ui/Icon";
import { KeyValue } from "@/components/ui/ListRow";
import { NoteBox } from "@/components/ui/NoteBox";
import { Sheet } from "@/components/ui/Sheet";
import { Tag } from "@/components/ui/Tag";
import { useChildSheet } from "../domain/useChildSheet";

export function ChildSheet(p: { id: string; guest?: string | null; informed?: boolean; onClose: () => void }) {
  const { child, failed } = useChildSheet(p.id);
  if (!child) {
    return (
      <Sheet title={failed ? "Could not load this child" : "Loading…"} onClose={p.onClose}>
        {failed ? (
          <Text className="text-app-row text-ink-secondary">Check your connection, close this and try again.</Text>
        ) : (
          <ActivityIndicator color="#2563eb" />
        )}
      </Sheet>
    );
  }
  const done = child.skills.filter((s) => s.done).length;
  return (
    <Sheet title={child.name} sub={`${child.about}${p.guest ? `. ${p.guest}` : ""}`} onClose={p.onClose}>
      {child.notes ? <NoteBox tone="warning" title={child.notes} detail="From the parent's notes" /> : null}
      {child.classes.map((c, i) => (
        <KeyValue key={`${c.title}-${i}`} name={c.title} value={c.when} />
      ))}
      {child.classes.length === 0 ? <Text className="pb-2 text-app-sub text-ink-secondary">Not in one of your classes.</Text> : null}
      {child.lastLessons ? (
        <KeyValue name="Last 4 lessons" value={child.lastLessons} last />
      ) : (
        <Text className="text-app-sub text-ink-secondary">No lessons marked yet.</Text>
      )}
      {p.informed ? <Tag label="Absent, parent informed" tone="info" className="mt-2.5" /> : null}
      {child.level ? (
        <>
          <View className="mb-2 mt-4 flex-row items-center justify-between">
            <Text className="text-app-section font-semibold text-ink">{child.level}</Text>
            {child.skills.length > 0 ? (
              <Text className="text-app-sub text-ink-secondary">
                {done} of {child.skills.length} done
              </Text>
            ) : null}
          </View>
          {child.levelNote ? <Text className="mb-2 text-app-sub text-ink-secondary">{child.levelNote}</Text> : null}
          {child.skills.map((s) => (
            <View key={s.id} className="min-h-11 flex-row items-center gap-3 border-b border-divider">
              <View
                className="h-6 w-6 items-center justify-center rounded-full"
                style={{ borderWidth: 1.5, borderColor: s.done ? "#166534" : "#d4d4d4", backgroundColor: s.done ? "#166534" : "#ffffff" }}
              >
                {s.done ? <Icon name="tick" size={16} color="#ffffff" /> : null}
              </View>
              <Text className="min-w-0 flex-1 text-app-row text-ink">{s.label}</Text>
              <Text className="text-app-sub text-ink-secondary">{s.grade ?? (s.done ? "Done" : "Not yet")}</Text>
            </View>
          ))}
          <Text className="mt-2 text-app-sub text-ink-secondary">
            {child.skills.length > 0 ? "The school sets these." : "The school has not listed skills for this level."}
          </Text>
        </>
      ) : null}
    </Sheet>
  );
}
