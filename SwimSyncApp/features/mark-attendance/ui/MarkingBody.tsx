import React, { useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { CheckRow } from "@/components/ui/CheckRow";
import { NoteBox } from "@/components/ui/NoteBox";
import { roleView } from "../domain/screenState";
import { childCount, firstName, markable, markOf, type Mode } from "../domain/marks";
import type { LessonMarking } from "../domain/useLessonMarking";
import { sharedNames, tellApart, useChildDetails } from "../domain/useChildDetails";
import type { StudentRow } from "../types";
import { ChildMarkRow } from "./ChildMarkRow";
import { MoreMarksSheet } from "./MoreMarksSheet";

const MODES: { mode: Mode; label: string; icon: IconName }[] = [
  { mode: "ran", label: "It ran", icon: "tick" },
  { mode: "rain", label: "Rained out", icon: "rain" },
  { mode: "coach", label: "Cancelled", icon: "stop" },
];

export function MarkingBody(p: {
  marking: LessonMarking;
  lessonName: string;
  laterLessons: number;
  sticky?: boolean;
  onChild: (id: string) => void;
}) {
  const { marking: m, lessonName, laterLessons, sticky = false, onChild } = p;
  const narrow = useWindowDimensions().width <= 360;
  const [more, setMore] = useState<StudentRow | null>(null);
  const { details, failed: detailsFailed, loading: detailsLoading } = useChildDetails(m.students.map((s) => s.id));
  const shared = sharedNames(m.students.map((s) => s.full_name));

  if (m.loading) {
    return (
      <View className="items-center py-8">
        <ActivityIndicator color="#2563eb" />
      </View>
    );
  }
  if (m.blocked && !m.blocked.ok) {
    return (
      <View className="mt-3.5">
        <NoteBox tone="warning" title={m.blocked.title} detail={m.blocked.detail} />
        <Button variant="secondary" label="Try again" onPress={m.reload} />
      </View>
    );
  }

  const { readOnly, notice } = roleView(m.role);
  const kids = markable(m.students, m.marks);
  const n = kids.length;
  const cancelled = m.mode !== "ran";

  return (
    <View className="mt-3.5">
      {notice ? <NoteBox tone="info" icon="eye" title={notice.title} detail={notice.detail} /> : null}
      {m.noticesFailed ? (
        <Text className="mb-2 text-app-sub text-status-warning-text">
          Messages from parents could not be loaded, so check who told you they can&apos;t come.
        </Text>
      ) : null}

      {m.shadowsFailed && !readOnly ? (
        <Text className="mb-2 text-app-sub text-status-warning-text">
          Coaches who shadow this lesson could not be loaded. If one was due, open this again before you save, so nobody is paid by mistake.
        </Text>
      ) : null}
      {detailsFailed ? (
        <Text className="mb-2 text-app-sub text-status-warning-text">
          Parents&apos; notes could not be loaded, so check for asthma and other notes before you start.
        </Text>
      ) : null}

      {!readOnly && n > 0 ? (
        <View
          accessibilityLabel="What happened"
          className="mb-1.5 flex-row gap-[3px] rounded-[9px] bg-selected p-[3px]"
        >
          {MODES.map(({ mode, label, icon }) => {
            const on = m.mode === mode;
            return (
              <TouchableOpacity
                key={mode}
                onPress={() => m.setMode(mode)}
                disabled={m.saving}
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled: m.saving }}
                aria-pressed={on}
                activeOpacity={0.7}
                className={`min-h-11 flex-row items-center justify-center gap-1.5 rounded-[7px] ${on ? "bg-surface" : ""}`}
                style={{ flexGrow: mode === "ran" ? 0.8 : 1, flexBasis: 0 }}
              >
                {narrow ? null : <Icon name={icon} size={18} color={on ? "#2563eb" : "#525252"} />}
                <Text className={`text-app-sub ${on ? "font-semibold text-ink" : "font-medium text-ink-secondary"}`}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      {!readOnly
        ? m.shadowsHere.map((coach) => (
            <CheckRow
              key={coach.coach_id}
              checked={coach.present}
              disabled={m.saving}
              title={`${/^coach\b/i.test(coach.name) ? "" : "Coach "}${coach.name} was present`}
              detail="Untick if not, so they aren't paid"
              onPress={() => m.toggleCoach(coach.coach_id)}
            />
          ))
        : null}

      {cancelled && !readOnly ? (
        <>
          <View className="pb-3 pt-3">
            <Text className="text-app-row font-semibold text-ink">
              {n === 1 ? firstName(kids[0].full_name) : `All ${childCount(n)}`}: {m.mode === "rain" ? "rained out" : "cancelled"}
            </Text>
            <Text className="text-app-sub text-ink-secondary">No charge to families.</Text>
          </View>
          {laterLessons > 0 ? (
            <View className="-mb-3">
              <CheckRow
              checked={m.later}
              disabled={m.saving}
              title={`Same for my ${laterLessons === 1 ? "later lesson" : `${laterLessons} later lessons`} today`}
              onPress={m.toggleLater}
            />
            </View>
          ) : null}
        </>
      ) : (
        <>
          {!readOnly && n > 1 ? (
            <View className="flex-row items-center border-b border-divider">
              <Text className="flex-1 text-app-sub text-ink-secondary">{childCount(n)}</Text>
              {(["absent", "present"] as const).map((what) => (
                <TouchableOpacity
                  key={what}
                  onPress={() => m.setAll(what)}
                  disabled={m.saving}
                  accessibilityRole="button"
                  className="min-h-11 items-center justify-center"
                  style={{ width: narrow ? 74 : 82 }}
                >
                  <Text className="text-app-sub font-semibold text-primary-hover">All {what}</Text>
                </TouchableOpacity>
              ))}
              <View className="w-[30px]" />
            </View>
          ) : null}
          {m.students.length === 0 ? (
            <Text className="py-3 text-app-row text-ink-secondary">No children in this lesson</Text>
          ) : null}
          {m.students.map((student) => (
            <ChildMarkRow
              key={student.id}
              student={student}
              name={tellApart(student.full_name, shared, details.get(student.id), detailsLoading)}
              marks={m.marks}
              told={m.told}
              detail={details.get(student.id)}
              readOnly={readOnly}
              disabled={m.saving || (detailsLoading && shared.has(student.full_name))}
              setMark={m.setMark}
              onChild={onChild}
              onMore={setMore}
            />
          ))}
        </>
      )}

      {!readOnly && n > 0 ? (
        <View className={sticky ? "web:sticky bottom-0 z-10 bg-surface pt-3.5" : "pt-3.5"} style={sticky ? { bottom: -16 } : undefined}>
          <SaveButton label={m.saving ? "Saving…" : m.button.label} ready={m.button.ready && !m.saving} onPress={m.handleSave} />
        </View>
      ) : null}

      {more ? (
        <MoreMarksSheet
          student={more}
          current={markOf(m.marks[more.id])}
          lesson={lessonName}
          onClose={() => setMore(null)}
          onPick={(mark) => {
            m.setMark(more, mark);
            setMore(null);
          }}
        />
      ) : null}
    </View>
  );
}

function SaveButton(p: { label: string; ready: boolean; onPress: () => Promise<void> }) {
  return (
    <TouchableOpacity
      testID="lesson-save"
      onPress={p.onPress}
      disabled={!p.ready}
      accessibilityRole="button"
      accessibilityState={{ disabled: !p.ready }}
      activeOpacity={0.8}
      className={`min-h-[50px] items-center justify-center rounded-[8px] px-4 ${p.ready ? "bg-primary" : "bg-selected"}`}
    >
      <Text className={`text-center text-app-row font-semibold ${p.ready ? "text-white" : "text-ink-secondary"}`}>
        {p.label}
      </Text>
    </TouchableOpacity>
  );
}
