import React from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SURFACE } from "@/components/ui/Surface";
import { Tag, type Tone } from "@/components/ui/Tag";
import { progressLabel, isFinished, type LessonProgress } from "@/lib/attendanceSummary";
import type { Session } from "@/features/roster/types";
import { formatDate } from "@/features/roster/domain/rosterFormat";

const PROGRESS_TONE: Record<LessonProgress["kind"], Tone> = {
  "no-students": "neutral",
  upcoming: "neutral",
  unmarked: "warning",
  partial: "warning",
  complete: "success",
};

export function PastSessions(p: {
  id: string;
  sessions: Session[];
  nothingToMark: boolean;
}) {
  const { id, sessions, nothingToMark } = p;
  if (sessions.length === 0 && nothingToMark) return null;
  return (
    <>
      <Text className="text-headline font-semibold text-ink mb-3">
        Past Sessions
      </Text>

      {sessions.length === 0 ? (
        <View className={`${SURFACE} items-center py-6`}>
          <Ionicons name="calendar-outline" size={32} color="#6b6b6b" />
          <Text className="text-body text-ink-secondary mt-2">
            No sessions recorded yet
          </Text>
        </View>
      ) : (
        <View className="gap-2">
          {sessions.map((session) => {
            const cancelled = session.cancelled === true;
            const complete = isFinished(session.progress);
            return (
              <TouchableOpacity
                key={session.session_date}
                onPress={() =>
                  router.push(
                    `/(coach)/classes/${id}/attendance?date=${session.session_date}&from=roster`
                  )
                }
                activeOpacity={0.8}
                className={`${SURFACE} flex-row items-center gap-3`}
              >
                <View className="flex-1 gap-1">
                  <Text
                    className={
                      cancelled
                        ? "text-body font-semibold text-ink-muted line-through"
                        : "text-body font-semibold text-ink"
                    }
                  >
                    {formatDate(session.session_date)}
                  </Text>
                  {cancelled ? (
                    <Text className="text-body-secondary text-ink-secondary">
                      Cancelled by your admin
                    </Text>
                  ) : (
                    <Tag
                      label={progressLabel(session.progress)}
                      tone={PROGRESS_TONE[session.progress.kind]}
                    />
                  )}
                  {session.summary ? (
                    <Text className="text-body-secondary text-ink-secondary">
                      {session.summary}
                    </Text>
                  ) : cancelled && session.cancelReason ? (
                    <Text className="text-body-secondary text-ink-secondary">
                      {session.cancelReason}
                    </Text>
                  ) : null}
                </View>
                <View className="flex-row items-center gap-1">
                  <Text className="text-body-secondary font-semibold text-primary">
                    {complete ? "Edit" : "Mark"}
                  </Text>
                  <Ionicons name="chevron-forward" size={14} color="#2563eb" />
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </>
  );
}
