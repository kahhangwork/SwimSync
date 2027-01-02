import React from "react";
import { Text, View } from "react-native";
import { NoteBox } from "@/components/ui/NoteBox";
import { waitingSince } from "@/lib/claimCandidates";
import type { Family, Lesson } from "../types";
import type { Absence } from "../domain/useAbsence";
import { schoolOf } from "../domain/family";
import type { Sheets } from "../domain/useSheets";
import { homeNews } from "../domain/homeView";
import { dayOf, daysUntil, formatTime, shortDay } from "../domain/format";
import { LinkText, Problem } from "./bits";
import { PrivacyNote } from "./PrivacyNote";

const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

function dayWords(l: Lesson, today: string) {
  const word = daysUntil(l.date, today);
  return word.startsWith("in ") ? ` on ${shortDay(l.date)}` : ` ${word}`;
}

export function HomeNotes({ family, absence, sheets }: { family: Family; absence: Absence; sheets: Sheets }) {
  const { cancelled, away } = homeNews(family);
  return (
    <>
      <PrivacyNote />
      {cancelled.map((l) => (
        <NoteBox
          key={l.key}
          tone="warning"
          title={`${l.child}'s lesson${dayWords(l, family.today)} is cancelled`}
          detail={`${shortDay(l.date)}, ${formatTime(l.start)}. ${l.reason ? `${sentence(l.reason)} ` : ""}You won't be charged.`}
        />
      ))}
      {away.map((l) => (
        <NoteBox key={l.key} tone="info" icon="tick" title={`${l.child} will be absent on ${dayOf(l, family.upcoming)}`}>
          <Text className="text-app-row text-ink">
            {l.notice?.bySchool ? "The school recorded this." : "You told the school."} {l.cls.coach} can see it.
          </Text>
          {l.started ? null : (
            <LinkText
              label={`${l.child} can come after all`}
              disabled={absence.saving}
              onPress={() => (family.billing === "legacy" && schoolOf(family, l.cls.schoolId)?.missHours == null ? absence.save({ away: [], back: [l] }) : sheets.show({ kind: "lesson", key: l.key }))}
            />
          )}
        </NoteBox>
      ))}
      {absence.problems.map((text) => (
        <Problem key={text} text={text} />
      ))}
    </>
  );
}

export function ClaimNotes(p: { family: Family; onDismiss: (id: string) => void; onAddChild: () => void }) {
  return (
    <>
      {p.family.claims.map((c) =>
        c.status === "pending" ? (
          <NoteBox
            key={c.id}
            tone="info"
            title={`The school is checking ${c.name}`}
            detail={`They may already know ${c.name}. We'll add ${c.name} here once they confirm. ${waitingSince(c.createdAt)}.`}
          />
        ) : (
          <NoteBox key={c.id} tone="neutral" icon="person" title={`The school says that wasn't ${c.name}`}>
            <Text className="text-app-row text-ink">You can add {c.name} yourself now. If this looks wrong, contact the school.</Text>
            <View className="flex-row gap-5">
              <LinkText label={`Add ${c.name}`} onPress={p.onAddChild} />
              <LinkText label="Close" onPress={() => p.onDismiss(c.id)} />
            </View>
          </NoteBox>
        )
      )}
    </>
  );
}
