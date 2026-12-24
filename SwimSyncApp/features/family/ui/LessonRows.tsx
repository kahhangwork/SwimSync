import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Icon } from "@/components/ui/Icon";
import { Tag, type Tone } from "@/components/ui/Tag";
import { stripeFor } from "@/lib/classColours";
import type { Lesson, PastLesson } from "../types";
import { dayParts, formatTime, markOf } from "../domain/format";

const KIND: Record<Lesson["kind"], string> = { class: "", makeup: "Make-up, ", extra: "Extra lesson, ", trial: "Trial, " };

function Row(p: {
  date: string;
  title: string;
  sub: string;
  stripe: string;
  off?: boolean;
  tag?: { label: string; tone: Tone } | null;
  testID: string;
  onPress: () => void;
}) {
  const { weekday, day, month } = dayParts(p.date);
  const struck = p.off ? { textDecorationLine: "line-through" as const } : undefined;
  const ink = p.off ? "text-ink-muted" : "text-ink";
  return (
    <TouchableOpacity
      testID={p.testID}
      onPress={p.onPress}
      accessibilityRole="button"
      activeOpacity={0.7}
      className="mb-2 min-h-[72px] flex-row items-center gap-3.5 rounded-[12px] border border-border bg-surface px-3.5 py-3"
    >
      <View className="w-[46px] items-center">
        <Text className="text-[12px] font-medium leading-[14px] text-ink-secondary">{weekday}</Text>
        <Text className={`text-[22px] font-semibold leading-[25px] ${ink}`} style={struck}>{day}</Text>
        <Text className="text-[12px] font-medium leading-[14px] text-ink-secondary">{month}</Text>
      </View>
      <View className="w-1 self-stretch rounded-[2px]" style={{ backgroundColor: p.off ? "#d4d4d4" : p.stripe }} />
      <View className="min-w-0 flex-1">
        <Text className={`text-app-row font-semibold ${ink}`} style={struck}>{p.title}</Text>
        <Text className="text-app-sub leading-[22px] text-ink-secondary">{p.sub}</Text>
      </View>
      {p.tag ? <Tag label={p.tag.label} tone={p.tag.tone} className="self-center" /> : <Icon name="next" size={22} color="#0a0a0a" />}
    </TouchableOpacity>
  );
}

export function NextLessonRow({ lesson: l, onPress }: { lesson: Lesson; onPress: () => void }) {
  const away = !l.cancelled && l.notice !== null;
  const sub = l.cancelled
    ? (l.reason ?? l.cls.title)
    : away
      ? (l.notice?.bySchool ? "The school knows" : "You told the school")
      : `${KIND[l.kind]}${l.cls.title}`;
  return (
    <Row
      testID={`next-${l.key}`}
      date={l.date}
      title={`${l.child}, ${formatTime(l.start)}`}
      sub={sub}
      stripe={stripeFor(l.cls.colour)}
      off={l.cancelled || away}
      tag={l.cancelled ? { label: "Cancelled", tone: "warning" } : away ? { label: "Absent", tone: "neutral" } : null}
      onPress={onPress}
    />
  );
}

export function PastLessonRow({ lesson: l, onPress }: { lesson: PastLesson; onPress: () => void }) {
  return (
    <Row
      testID={`past-${l.key}`}
      date={l.date}
      title={l.start ? `${l.child}, ${formatTime(l.start)}` : l.child}
      sub={l.title}
      stripe={stripeFor(l.colour)}
      tag={markOf(l.status)}
      onPress={onPress}
    />
  );
}
