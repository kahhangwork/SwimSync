import React from "react";
import { Text, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { Icon } from "@/components/ui/Icon";
import type { StudentRow } from "../types";
import { cameAnyway, MARK_LABEL, markOf, type Mark, type Marks } from "../domain/marks";
import type { ChildDetail } from "../domain/useChildDetails";

const MARK = "h-[46px] items-center justify-center rounded-[8px] border";
const IDLE = `${MARK} border-border-strong bg-surface`;
const HERE = `${MARK} border-status-success-text bg-status-success-text`;
const AWAY = `${MARK} border-ink-secondary bg-ink-secondary`;

function MarkButton(p: {
  word: string;
  label: string;
  on: boolean;
  onClass: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const narrow = useWindowDimensions().width <= 360;
  return (
    <TouchableOpacity
      onPress={p.onPress}
      disabled={p.disabled}
      accessibilityRole="button"
      accessibilityLabel={p.label}
      accessibilityState={{ selected: p.on, disabled: p.disabled }}
      aria-pressed={p.on}
      activeOpacity={0.7}
      className={p.on ? p.onClass : IDLE}
      style={{ width: narrow ? 60 : 74 }}
    >
      <Text className={`text-app-row font-semibold ${p.on ? "text-white" : "text-ink"}`} style={narrow ? { fontSize: 13 } : undefined}>{p.word}</Text>
    </TouchableOpacity>
  );
}

function infoLine(student: StudentRow, mark: Mark | null, informed: boolean, detail: ChildDetail | undefined) {
  if (mark && mark !== "here" && mark !== "away" && mark !== "ask") return { text: MARK_LABEL[mark], tone: "plain" };
  if (informed) return { text: cameAnyway(mark) ? "Came after all" : "Parent informed", tone: "info" };
  if (detail?.notes) return { text: detail.notes, tone: "warning" };
  if (student.isTrial) return { text: "Trial", tone: "plain" };
  if (student.isMakeup) return { text: "Make-up", tone: "plain" };
  if (student.attendedOnly) return { text: "Not enrolled", tone: "plain" };
  if (!detail) return null;
  return { text: detail.level ?? "No level yet", tone: "plain" };
}

const INFO_TONE: Record<string, string> = {
  plain: "text-app-note text-ink-secondary",
  info: "text-app-note font-medium text-status-info-text",
  warning: "text-app-note font-medium text-status-warning-text",
};

export function ChildMarkRow(p: {
  student: StudentRow;
  name: string;
  marks: Marks;
  told: ReadonlySet<string>;
  detail: ChildDetail | undefined;
  readOnly: boolean;
  disabled: boolean;
  setMark: (student: StudentRow, mark: Mark) => void;
  onChild: (id: string) => void;
  onMore: (student: StudentRow) => void;
}) {
  const { student, name, marks, told, detail, readOnly, disabled, setMark, onChild, onMore } = p;
  const holiday = marks[student.id]?.top === "holiday";
  const mark = markOf(marks[student.id]);
  const info = holiday
    ? { text: "Public holiday, no charge", tone: "plain" }
    : infoLine(student, mark, told.has(student.id), detail);
  const here = cameAnyway(mark);
  return (
    <View testID={`child-row-${student.id}`} className="border-b border-divider py-2">
      <View className="flex-row items-center gap-2">
        <TouchableOpacity
          onPress={() => onChild(student.id)}
          accessibilityRole="button"
          accessibilityLabel={`About ${name}`}
          activeOpacity={0.7}
          className="min-h-11 min-w-0 flex-1 justify-center"
        >
          <Text className="text-app-row font-semibold text-ink">{name}</Text>
          {info ? <Text className={INFO_TONE[info.tone]}>{info.text}</Text> : null}
          {detail?.notes && info?.tone !== "warning" ? <Text className={INFO_TONE.warning}>{detail.notes}</Text> : null}
        </TouchableOpacity>
        {readOnly || holiday ? (
          mark && mark !== "ask" ? <Text className="text-app-sub text-ink-secondary">{MARK_LABEL[mark]}</Text> : null
        ) : (
          <>
            <MarkButton word="Absent" label={`${name}: Absent`} on={mark === "away"} onClass={AWAY} disabled={disabled} onPress={() => setMark(student, "away")} />
            <MarkButton word="Present" label={`${name}: Present`} on={here} onClass={HERE} disabled={disabled} onPress={() => setMark(student, "here")} />
            <TouchableOpacity
              onPress={() => onMore(student)}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={`More for ${name}`}
              className="-mr-2.5 h-[46px] w-10 items-center justify-center"
            >
              <Icon name="more" size={20} color="#525252" />
            </TouchableOpacity>
          </>
        )}
      </View>
      {!readOnly && student.isTrial && here ? (
        <View
          accessibilityLabel={`Was ${name}'s trial free or paid?`}
          className="flex-row items-center justify-end gap-2 pb-0.5 pr-[38px] pt-2"
        >
          <Text className="text-app-sub text-ink-secondary">Trial was</Text>
          <MarkButton word="Free" label={`${name}: Free trial`} on={mark === "free"} onClass={HERE} disabled={disabled} onPress={() => setMark(student, "free")} />
          <MarkButton word="Paid" label={`${name}: Paid trial`} on={mark === "paid"} onClass={HERE} disabled={disabled} onPress={() => setMark(student, "paid")} />
        </View>
      ) : null}
    </View>
  );
}
