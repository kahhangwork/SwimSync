import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Icon } from "@/components/ui/Icon";
import { NoteBox } from "@/components/ui/NoteBox";
import { discColours, initialsOf, stripeFor } from "@/lib/classColours";
import { ageFromDob } from "@/lib/lessonDates";
import type { Child, ClassInfo, Family } from "../types";
import type { Sheets } from "../domain/useSheets";
import { schoolOf } from "../domain/family";
import { useOpenLink } from "../domain/useOpenLink";
import { dayWord, fullDate, plural, timeRange } from "../domain/format";
import { ChildProgress } from "./ChildProgress";
import { PackLeft } from "./PackLeft";
import { NextLessonRow, PastLessonRow } from "./LessonRows";
import { Card, LinkText, Press, SectionHead } from "./bits";

export function ChildHead({ child, onBack, onEdit }: { child: Child; onBack: () => void; onEdit: () => void }) {
  const colours = discColours(child.fullName);
  const age = ageFromDob(child.dob);
  const about = [age === null ? null : `${plural(age, "year")} old`, child.dob ? fullDate(child.dob) : null].filter(Boolean).join(", ");
  return (
    <>
      <BackLink onBack={onBack} />
      <View className="flex-row items-center gap-3 px-5 pt-1.5">
        <View aria-hidden className="h-[52px] w-[52px] items-center justify-center rounded-full" style={{ backgroundColor: colours.background }}>
          <Text className="text-[18px] font-semibold" style={{ color: colours.text }}>{initialsOf(child.fullName)}</Text>
        </View>
        <View className="min-w-0 flex-1">
          <Text accessibilityRole="header" className="text-app-title font-semibold text-ink">{child.fullName}</Text>
          <Text className="text-app-sub text-ink-secondary">{about || "Birthday not added"}</Text>
        </View>
        <Press look="plain" label="Edit" className="px-4" onPress={onEdit} />
      </View>
    </>
  );
}

export function BackLink({ onBack }: { onBack: () => void }) {
  return (
    <TouchableOpacity onPress={onBack} accessibilityRole="button" className="ml-3.5 mt-3 min-h-11 flex-row items-center gap-1 self-start">
      <Icon name="back" size={20} color="#1d4ed8" />
      <Text className="text-app-row font-semibold text-primary-hover">Back</Text>
    </TouchableOpacity>
  );
}

function ClassCard({ cls, children }: { cls: ClassInfo; children?: React.ReactNode }) {
  const { maps } = useOpenLink();
  const address = cls.address;
  return (
    <Card className="mb-3">
      <View className="flex-row gap-3">
        <View className="w-1 self-stretch rounded-[2px]" style={{ backgroundColor: stripeFor(cls.colour) }} />
        <View className="min-w-0 flex-1">
          <Text className="text-app-section font-semibold text-ink">{cls.title}</Text>
          <Text className="text-app-row text-ink">{dayWord(cls.day)}, {timeRange(cls)}</Text>
          <Text className="text-app-sub text-ink-secondary">{[cls.coach, cls.place].filter(Boolean).join(", ")}</Text>
          {cls.placeNote ? <Text className="text-app-sub text-ink-secondary">{cls.placeNote}</Text> : null}
          {address ? <LinkText icon="pin" label="Directions" onPress={() => maps(address)} /> : null}
        </View>
      </View>
      {children ? <View className="mt-3.5 border-t border-divider pt-3.5">{children}</View> : null}
    </Card>
  );
}

export function ChildBody(p: { family: Family; child: Child; showing: boolean; sheets: Sheets; onSeeAll: (seg: "next" | "past") => void }) {
  const { family, child, showing, sheets, onSeeAll } = p;
  const next = family.upcoming.filter((l) => l.childId === child.id).slice(0, 2);
  const past = family.past.filter((l) => l.childId === child.id).slice(0, 3);
  const level = child.level;
  const total = level?.skills.length ?? 0;
  const school = schoolOf(family, child.schoolId);
  return (
    <>
      {!child.active ? (
        <NoteBox tone="neutral" icon="clock" title="No longer attending" detail="Past lessons and payments are still here. If this looks wrong, contact the school." />
      ) : child.classes.length === 0 ? (
        <NoteBox tone="info" title="Not in a class yet" detail={`${school?.name ?? "The school"} picks the class.`} />
      ) : null}
      {child.classes.map((cls, i) => (
        <ClassCard key={cls.id} cls={cls}>
          {i === child.classes.length - 1 ? <PackLeft family={family} child={child} wide /> : null}
        </ClassCard>
      ))}
      {next.length > 0 ? (
        <>
          <SectionHead title="Coming up" afterCards>
            <LinkText label="See all" onPress={() => onSeeAll("next")} />
          </SectionHead>
          {next.map((l) => (
            <NextLessonRow key={l.key} lesson={l} onPress={() => sheets.show({ kind: "lesson", key: l.key })} />
          ))}
        </>
      ) : null}
      {level ? (
        <>
          <View className="mb-2 mt-[18px] flex-row items-center justify-between gap-3">
            <Text accessibilityRole="header" className="text-app-section font-semibold text-ink">{level.label}</Text>
            {total > 0 ? <Text className="text-app-sub text-ink-secondary">{level.done} of {total} skills done</Text> : null}
          </View>
          {total > 0 || level.note ? <Card>
            {total > 0 ? (
              <View className="mb-1.5 h-2 overflow-hidden rounded-[4px] bg-border">
                <View className="h-2 bg-primary" style={{ width: `${(level.done / total) * 100}%` }} />
              </View>
            ) : null}
            {level.note ? <Text className="my-1.5 text-app-sub text-ink-secondary">{level.note}</Text> : null}
            {level.skills.map((s, i) => (
              <View key={s.id} className={`min-h-11 flex-row items-center gap-3 ${i < total - 1 ? "border-b border-divider" : ""}`}>
                <View
                  className="h-6 w-6 items-center justify-center rounded-full"
                  style={{ borderWidth: 1.5, borderColor: s.done ? "#166534" : "#d4d4d4", backgroundColor: s.done ? "#166534" : "#ffffff" }}
                >
                  {s.done ? <Icon name="tick" size={16} color="#ffffff" /> : null}
                </View>
                <Text className="min-w-0 flex-1 text-app-row text-ink">{s.label}</Text>
                <Text className="text-app-sub text-ink-secondary">{s.grade?.label ?? "Not yet"}</Text>
              </View>
            ))}
          </Card> : null}
        </>
      ) : null}
      <ChildProgress key={child.id} family={family} childId={child.id} showing={showing} />
      {past.length > 0 ? (
        <>
          <SectionHead title="Last lessons">
            <LinkText label="See all" onPress={() => onSeeAll("past")} />
          </SectionHead>
          {past.map((l) => (
            <PastLessonRow key={l.key} lesson={l} onPress={() => sheets.show({ kind: "past", key: l.key })} />
          ))}
        </>
      ) : null}
    </>
  );
}
