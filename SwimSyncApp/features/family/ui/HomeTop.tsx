import React from "react";
import { Text, View } from "react-native";
import { Pool } from "@/components/ui/Pool";
import type { Family, Lesson } from "../types";
import type { Sheets } from "../domain/useSheets";
import type { HomeView } from "../domain/homeView";
import { useOpenLink } from "../domain/useOpenLink";
import { daysUntil, shortDay, timeRange } from "../domain/format";
import { Press } from "./bits";

const SOFT = "#e6eeff";
const Soft = ({ children }: { children: React.ReactNode }) => (
  <Text className="text-app-row" style={{ color: SOFT }}>{children}</Text>
);
const Big = ({ children }: { children: React.ReactNode }) => (
  <Text accessibilityRole="header" className="mb-2 mt-1 font-semibold text-white" style={{ fontSize: 40, lineHeight: 42, letterSpacing: -1.4 }}>
    {children}
  </Text>
);

function NextLesson({ lesson: l, today, sheets }: { lesson: Lesson; today: string; sheets: Sheets }) {
  const { maps } = useOpenLink();
  const address = l.cls.address;
  return (
    <>
      <Text className="text-app-row font-medium" style={{ color: SOFT }}>Next lesson, {daysUntil(l.date, today)}</Text>
      <Big>{shortDay(l.date)}</Big>
      <Text className="text-[18px] font-semibold leading-[24px] text-white">{l.child}, {timeRange(l)}</Text>
      {l.cls.place ? <Soft>{l.cls.place}</Soft> : null}
      <Soft>{l.cls.coach}</Soft>
      <View className="mt-[18px] flex-row gap-2.5">
        {address ? <Press look="onBlue" icon="pin" label="Directions" className="flex-1" onPress={() => maps(address)} /> : null}
        {l.started ? null : (
          <Press look="ghost" label="Can't make it" className="flex-1" onPress={() => sheets.show({ kind: "cant", childId: l.childId, ticked: l.key })} />
        )}
      </View>
    </>
  );
}

export function HomeTop(p: { family: Family; view: HomeView; sheets: Sheets; onAddChild: () => void; onJoin: () => void }) {
  const { family, view, sheets, onAddChild, onJoin } = p;
  return (
    <Pool>
      <View className="mb-5 flex-row justify-between gap-3">
        <Text className="text-app-sub font-medium" style={{ color: SOFT }}>Hi {family.parentCalled}</Text>
        <Text className="text-app-sub font-medium" style={{ color: SOFT }}>{shortDay(family.today)}</Text>
      </View>
      {view.kind === "next" ? <NextLesson lesson={view.lesson} today={family.today} sheets={sheets} /> : null}
      {view.kind === "none" ? (
        <>
          <Text className="text-app-row font-medium" style={{ color: SOFT }}>Next lesson</Text>
          <Big>None planned</Big>
          <Soft>{view.why}</Soft>
        </>
      ) : null}
      {view.kind === "waiting" ? (
        <>
          <Text className="text-app-row font-medium" style={{ color: SOFT }}>You&apos;re all set up</Text>
          <Big>Finding {view.child} a class</Big>
          <Soft>
            {view.school.name} picks the class that suits {view.child}. The first lesson will show here.
          </Soft>
          {view.school.phone ? (
            <Press look="onBlue" icon="chat" label="Contact the school" className="mt-[18px]" onPress={() => sheets.show({ kind: "contact", schoolId: view.school.id })} />
          ) : null}
        </>
      ) : null}
      {view.kind === "noChildren" ? (
        <>
          <Text className="text-app-row font-medium" style={{ color: SOFT }}>One more step</Text>
          <Big>Add your child</Big>
          <Soft>{view.joined ? "The school picks a class once your child is added." : "Join your school first, then add your child."}</Soft>
          <Press look="onBlue" icon="plus" label={view.joined ? "Add child" : "Join your school"} className="mt-[18px]" onPress={view.joined ? onAddChild : onJoin} />
        </>
      ) : null}
    </Pool>
  );
}
