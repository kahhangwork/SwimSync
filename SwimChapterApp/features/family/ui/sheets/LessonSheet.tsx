import React from "react";
import { View } from "react-native";
import { formatSgd } from "@/lib/money";
import { KeyValue } from "@/components/ui/ListRow";
import { NoteBox } from "@/components/ui/NoteBox";
import { Sheet } from "@/components/ui/Sheet";
import type { Family, Lesson } from "../../types";
import type { Sheets } from "../../domain/useSheets";
import type { Absence } from "../../domain/useAbsence";
import { MISSED_LESSON } from "../../constants";
import { missText, takeBackText } from "../../domain/missText";
import { useMissCosts } from "../../domain/useMissCosts";
import { costText } from "../../domain/costText";
import { useOpenLink } from "../../domain/useOpenLink";
import { shortDay, timeRange } from "../../domain/format";
import { schoolOf } from "../../domain/family";
import { LinkText, Press, Problem } from "../bits";

export function LessonSheet({ family, lesson: l, sheets, absence }: { family: Family; lesson: Lesson; sheets: Sheets; absence: Absence }) {
  const { maps } = useOpenLink();
  const away = !l.cancelled && l.notice !== null;
  const address = l.cls.address;
  const where = [l.cls.place, l.cls.placeNote].filter(Boolean).join("\n") || "Ask the school";
  const open = !l.cancelled && !l.started;
  const misses = useMissCosts(family, l.cancelled ? [] : [l]);
  const miss = misses.of(l);
  const phone = schoolOf(family, l.cls.schoolId)?.phone;
  return (
    <Sheet title={shortDay(l.date)} sub={`${l.child}, ${l.cls.title}`} onClose={sheets.close}>
      {l.cancelled ? (
        <NoteBox tone="warning" title="Cancelled" detail={`${l.reason ? `${l.reason}. ` : ""}You won't be charged.`} />
      ) : null}
      {away ? (
        <NoteBox
          tone="info"
          icon="tick"
          title={`${l.child} will be absent`}
          detail={`${l.notice?.bySchool ? "The school recorded this." : "You told the school."} ${l.cls.coach} can see it.`}
        />
      ) : null}
      <KeyValue name="Time" value={timeRange(l)} />
      <KeyValue name="Where" value={where} />
      <KeyValue name="Coach" value={l.cls.coach} />
      {family.billing === "active" && l.cost?.from === "package" && l.price ? (
        <KeyValue name="Individual rate" value={formatSgd(l.price)} />
      ) : null}
      {l.cost || misses.hours === null ? <KeyValue name="Cost" value={l.cost ? costText(l.cost, family) : MISSED_LESSON.charge} last={misses.hours === null} /> : null}
      {misses.hours !== null ? (
        <KeyValue
          name={away ? "Cost" : "If missed"}
          value={miss ? missText(miss, Date.now()) : misses.failed ? "Could not be loaded. Close this and try again" : "Loading…"}
          last
        />
      ) : null}
      {away && open && misses.hours !== null && miss?.cost !== "free" ? (
        <View className="mt-3.5">
          <NoteBox tone="warning" title={`Is ${l.child} coming after all?`} detail={takeBackText(l.child, misses.hours)} />
        </View>
      ) : null}
      {absence.problems.map((text) => (
        <Problem key={text} text={text} />
      ))}
      <View className="mt-4 flex-row gap-2.5">
        {address ? <Press look="plain" icon="pin" label="Directions" className="flex-1" onPress={() => maps(address)} /> : null}
        {l.cancelled || l.started ? null : away ? (
          <Press
            label={absence.saving ? "Saving…" : `${l.child} can come`}
            disabled={absence.saving}
            className="flex-1"
            onPress={async () => {
              const here = sheets.open;
              if (await absence.save({ away: [], back: [l] })) sheets.swap(here, null);
            }}
          />
        ) : (
          <Press label="Can't make it" className="flex-1" onPress={() => sheets.show({ kind: "cant", childId: l.childId, ticked: l.key })} />
        )}
      </View>
      {phone ? (
        <LinkText label="Contact the school" icon="chat" className="mt-2.5" onPress={() => sheets.show({ kind: "contact", schoolId: l.cls.schoolId })} />
      ) : null}
    </Sheet>
  );
}
