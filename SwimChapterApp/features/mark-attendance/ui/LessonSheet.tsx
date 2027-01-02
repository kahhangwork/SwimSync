import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Disc } from "@/components/ui/Disc";
import { ListRow } from "@/components/ui/ListRow";
import { NoteBox } from "@/components/ui/NoteBox";
import { Sheet } from "@/components/ui/Sheet";
import { Tag } from "@/components/ui/Tag";
import type { LessonChild, WeekLesson } from "../types";
import { childCount, MARK_LABEL, markOf } from "../domain/marks";
import { fromDBStatus } from "../domain/attendanceStatus";
import { needsMarks, roleLine, shortDay } from "../domain/todayView";
import { formatTime } from "../domain/scheduleFormat";
import { ageLine, sharedNames, tellApart, useChildDetails } from "../domain/useChildDetails";
import { useOpenMaps } from "../domain/useOpenMaps";

function endOf(lesson: WeekLesson, child: LessonChild) {
  if (child.status) {
    const mark = markOf(fromDBStatus(child.status));
    return <Tag label={mark && mark !== "ask" ? MARK_LABEL[mark] : "Public holiday"} tone={mark === "here" ? "success" : "neutral"} className="self-center" />;
  }
  if (lesson.told.includes(child.id)) return <Tag label="Absent, parent informed" tone="info" className="self-center" />;
  return child.guest ? <Tag label={child.guest} tone="neutral" className="self-center" /> : undefined;
}

export function LessonSheet(p: {
  lesson: WeekLesson;
  today: string;
  onChild: (id: string) => void;
  onMark: () => void;
  onClose: () => void;
}) {
  const { lesson: l, today, onChild, onMark, onClose } = p;
  const { details, failed: detailsFailed } = useChildDetails(l.children.map((c) => c.id));
  const shared = sharedNames(l.children.map((c) => c.name));
  const openMaps = useOpenMaps();
  const marked = l.children.some((c) => c.status !== null);
  const role = roleLine(l);
  const canMarkNow = needsMarks(l) && l.date <= today;
  return (
    <Sheet title={l.title} sub={`${shortDay(l.date)}, ${formatTime(l.startTime)} to ${formatTime(l.endTime)}`} onClose={onClose}>
      {l.cancelled ? (
        <NoteBox
          tone="warning"
          title="Cancelled by the school"
          detail={`${l.cancelReason ? `${l.cancelReason.replace(/\.$/, "")}. ` : ""}Nothing to mark.`}
        />
      ) : l.role === "covered" || l.role === "shadow" ? (
        <NoteBox
          tone="info"
          title={l.role === "covered" ? "Another coach takes this one" : "You're shadowing this lesson"}
          detail="You don't need to mark it."
        />
      ) : null}
      <View className="flex-row items-center gap-3">
        <View className="min-w-0 flex-1">
          {role && l.role === "cover" ? <Text className="text-app-sub text-ink-secondary">{role}</Text> : null}
          {l.location !== "—" ? <Text className="text-app-sub text-ink-secondary">{l.location}</Text> : null}
        </View>
        {l.location !== "—" ? (
          <TouchableOpacity
            onPress={() => openMaps(l)}
            accessibilityRole="link"
            className="min-h-11 flex-row items-center gap-1.5"
          >
            <Icon name="pin" size={18} color="#1d4ed8" />
            <Text className="text-app-row font-semibold text-primary-hover">Directions</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <Text className="mt-2 text-app-row font-semibold text-ink">{childCount(l.children.length)}</Text>
      {detailsFailed ? (
        <Text className="text-app-sub text-status-warning-text">Ages and parents&apos; notes could not be loaded. Close this and try again.</Text>
      ) : null}
      {l.children.map((c, i) => {
        const detail = details.get(c.id);
        return (
          <ListRow
            key={c.id}
            lead={<Disc name={c.name} />}
            title={tellApart(c.name, shared, detail)}
            strong
            lines={[
              ageLine(detail),
              detail?.notes ? <Text className="text-app-sub font-medium leading-[22px] text-status-warning-text">{detail.notes}</Text> : null,
            ]}
            end={endOf(l, c)}
            last={i === l.children.length - 1}
            onPress={() => onChild(c.id)}
          />
        );
      })}
      {canMarkNow ? (
        <Button
          variant={marked ? "secondary" : "primary"}
          label={marked ? "Edit attendance" : "Mark attendance"}
          onPress={onMark}
          className="mt-4"
        />
      ) : needsMarks(l) ? (
        <Text className="mt-3.5 text-app-sub text-ink-secondary">You can mark this lesson on the day.</Text>
      ) : null}
    </Sheet>
  );
}
