import React from "react";
import { View, Text } from "react-native";
import { Surface } from "@/components/ui/Surface";
import { formatSgDate } from "@/lib/lessonDates";
import type { Guest, Extra } from "@/features/roster/types";

function Panel(p: { title: string; rows: { key: string; name: string; date: string }[]; note: string }) {
  return (
    <Surface className="mb-5">
      <Text className="text-body font-semibold text-ink">{p.title}</Text>
      {p.rows.map((r) => (
        <View key={r.key} className="mt-2 flex-row items-center justify-between gap-3">
          <Text className="flex-1 text-body text-ink">{r.name}</Text>
          <Text className="text-body-secondary text-ink-secondary">{r.date}</Text>
        </View>
      ))}
      <Text className="mt-2 text-body-secondary text-ink-secondary">{p.note}</Text>
    </Surface>
  );
}

export function UpcomingGuests(p: {
  upcomingTrials: Guest[];
  upcomingMakeups: Guest[];
  upcomingExtras: Extra[];
}) {
  const { upcomingTrials, upcomingMakeups, upcomingExtras } = p;
  return (
    <>
      {upcomingTrials.length > 0 && (
        <Panel
          title={`Trial${upcomingTrials.length === 1 ? "" : "s"} coming up`}
          rows={upcomingTrials.map((tr) => ({
            key: `${tr.id}-${tr.session_date}`,
            name: tr.full_name,
            date: formatSgDate(tr.session_date),
          }))}
          note="Trying one lesson — mark them like anyone else on the day."
        />
      )}

      {upcomingMakeups.length > 0 && (
        <Panel
          title={`Make-up${upcomingMakeups.length === 1 ? "" : "s"} coming up`}
          rows={upcomingMakeups.map((mk) => ({
            key: `${mk.id}-${mk.session_date}`,
            name: mk.full_name,
            date: formatSgDate(mk.session_date),
          }))}
          note="Joining this one lesson as a make-up — mark them like anyone else on the day."
        />
      )}

      {upcomingExtras.length > 0 && (
        <Panel
          title={`Extra lesson${upcomingExtras.length === 1 ? "" : "s"} coming up`}
          rows={upcomingExtras.map((ex) => ({
            key: ex.id,
            name: ex.reason,
            date: formatSgDate(ex.session_date),
          }))}
          note="Not this class's usual day — mark it as normal once it has taken place."
        />
      )}
    </>
  );
}
