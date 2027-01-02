import React from "react";
import { Text, TouchableOpacity } from "react-native";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import type { StudentRow } from "../types";
import { firstName, MARK_LABEL, optionsFor, type Mark, type SavedMark } from "../domain/marks";

const ICONS: Record<SavedMark, IconName> = {
  here: "tick",
  away: "absent",
  rain: "rain",
  coach: "stop",
  free: "gift",
  paid: "card",
};

export function MoreMarksSheet(p: {
  student: StudentRow;
  current: Mark | null;
  lesson: string;
  onPick: (mark: SavedMark) => void;
  onClose: () => void;
}) {
  const { student, current, lesson, onPick, onClose } = p;
  return (
    <Sheet title={student.full_name} sub={`Only for ${firstName(student.full_name)}. ${lesson}`} onClose={onClose}>
      {optionsFor(student).map((mark) => {
        const on = current === mark;
        return (
          <TouchableOpacity
            key={mark}
            onPress={() => onPick(mark)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            aria-pressed={on}
            activeOpacity={0.7}
            className={`mb-2.5 min-h-[64px] flex-row items-center gap-3.5 rounded-[10px] px-3.5 py-3 ${
              on ? "border-2 border-ink" : "border border-border-strong"
            }`}
          >
            <Icon name={ICONS[mark]} size={22} color="#0a0a0a" />
            <Text className="flex-1 text-app-row font-semibold text-ink">{MARK_LABEL[mark]}</Text>
            {on ? <Icon name="tick" size={22} color="#0a0a0a" /> : null}
          </TouchableOpacity>
        );
      })}
    </Sheet>
  );
}
