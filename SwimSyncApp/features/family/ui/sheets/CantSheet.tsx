import React, { useState } from "react";
import { Text, View } from "react-native";
import { CheckRow } from "@/components/ui/CheckRow";
import { Dialog } from "@/components/ui/Dialog";
import { NoteBox } from "@/components/ui/NoteBox";
import { Sheet } from "@/components/ui/Sheet";
import type { Child, Family, Lesson } from "../../types";
import type { Sheets } from "../../domain/useSheets";
import { changesOf, whenOf, type Absence } from "../../domain/useAbsence";
import { MISSED_LESSON } from "../../constants";
import { packOwner } from "../../domain/costText";
import { packsFor } from "../../domain/packsFor";
import { lessonCount, listOf, shortDay } from "../../domain/format";
import { Press, Problem } from "../bits";

type Pick = "away" | { back: string | null };

const isAway = (l: Lesson, pick: Pick | undefined) =>
  pick === "away" || (l.notice !== null && (pick === undefined || pick.back !== l.notice.id));

export function CantSheet(p: { family: Family; child: Child; ticked: string; sheets: Sheets; absence: Absence }) {
  const { family, child, sheets, absence } = p;
  const lessons = family.upcoming.filter((l) => l.childId === child.id && !l.started);
  const open = lessons.filter((l) => !l.cancelled);
  const [picked, setPicked] = useState<ReadonlyMap<string, Pick>>(() => new Map([[p.ticked, "away"]]));
  const ticked = new Set(open.filter((l) => isAway(l, picked.get(l.key))).map((l) => l.key));
  const nameOf = (l: Lesson) =>
    lessons.some((o) => o.key !== l.key && o.date === l.date && o.start === l.start) ? `${whenOf(l)}, ${l.cls.title}` : whenOf(l);
  const [asking, setAsking] = useState(false);
  const { away, back } = changesOf(open, ticked);
  const changed = away.length + back.length;
  const coaches = listOf([...new Set(open.map((l) => l.cls.coach))]);
  const pack = packsFor(family, child).packs.find((k) => k.left > 0);

  function toggle(l: Lesson) {
    absence.clear();
    setPicked((prev) => new Map(prev).set(l.key, ticked.has(l.key) ? { back: l.notice?.id ?? null } : "away"));
  }

  async function save() {
    const here = sheets.open;
    const saved = await absence.save({ away, back });
    setAsking(false);
    if (saved) sheets.swap(here, null);
  }

  const label = changed === 0 ? "Tick a lesson first" : away.length > 0 ? `Tell the school, ${lessonCount(away.length)}` : "Save";

  return (
    <Sheet title={`${child.name} can't make it`} sub="Tick every lesson to miss" onClose={sheets.close}>
      {lessons.map((l) =>
        l.cancelled ? (
          <View key={l.key} className="min-h-[52px] flex-row items-center gap-3">
            <View className="h-6 w-6 rounded-control border-border-strong" style={{ borderWidth: 1.5 }} />
            <Text className="text-app-row text-ink-muted">{shortDay(l.date)}, already cancelled</Text>
          </View>
        ) : (
          <View key={l.key} className="-mb-3">
            <CheckRow checked={ticked.has(l.key)} disabled={absence.saving} title={nameOf(l)} onPress={() => toggle(l)} />
          </View>
        )
      )}
      <View className="mt-6">
        <NoteBox
          tone="info"
          icon="tick"
          detail={`The school and ${coaches || "the coach"} see this straight away. ${pack ? MISSED_LESSON.fromPackage(packOwner(pack.child)) : MISSED_LESSON.billed}`}
        />
      </View>
      {absence.problems.map((text) => (
        <Problem key={text} text={text} />
      ))}
      <Press label={absence.saving ? "Saving…" : label} disabled={changed === 0 || absence.saving} onPress={away.length > 0 ? () => setAsking(true) : save} />
      {asking ? (
        <Dialog
          title={`Tell the school ${child.name} will be absent?`}
          yes="Yes, tell the school"
          busy={absence.saving}
          onYes={save}
          onNo={() => setAsking(false)}
        >
          {away.map((l) => (
            <Text key={l.key} className="text-app-row font-semibold text-ink">{nameOf(l)}</Text>
          ))}
          {back.length > 0 ? (
            <Text className="mt-1.5 text-app-row text-ink">Coming after all: {listOf(back.map(nameOf))}</Text>
          ) : null}
          <Text className="mt-1.5 text-app-sub text-ink-secondary">You can change this until the lesson starts.</Text>
        </Dialog>
      ) : null}
    </Sheet>
  );
}
