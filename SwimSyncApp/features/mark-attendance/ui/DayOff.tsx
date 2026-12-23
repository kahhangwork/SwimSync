import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Icon } from "@/components/ui/Icon";
import { Pool } from "@/components/ui/Pool";
import type { WeekLesson } from "../types";
import { formatTime } from "../domain/scheduleFormat";
import { nextDayWord, shortDay } from "../domain/todayView";
import { useOpenMaps } from "../domain/useOpenMaps";

const SOFT = "#e6eeff";

export function DayOff(p: { coach: string; today: string; next: WeekLesson | null; onWeek: () => void }) {
  const { coach, today, next, onWeek } = p;
  const openMaps = useOpenMaps();
  return (
    <Pool>
      <View className="mb-5 flex-row justify-between gap-3">
        <Text className="text-app-sub font-medium" style={{ color: SOFT }}>{coach}</Text>
        <Text className="text-app-sub font-medium" style={{ color: SOFT }}>{shortDay(today)}</Text>
      </View>
      <Text className="text-app-row font-medium" style={{ color: SOFT }}>
        {next ? `No lessons today. Next lesson, ${nextDayWord(next.date, today)}` : "No lessons today"}
      </Text>
      {next ? (
        <>
          <Text className="mb-2 mt-1 font-semibold text-white" style={{ fontSize: 40, lineHeight: 42, letterSpacing: -1.4 }}>
            {shortDay(next.date).split(" ")[0]}, {formatTime(next.startTime)}
          </Text>
          <Text className="text-[18px] font-semibold text-white">{next.title}</Text>
          {next.location !== "—" ? <Text className="text-app-row" style={{ color: SOFT }}>{next.location}</Text> : null}
        </>
      ) : null}
      <View className="mt-[18px] flex-row gap-2.5">
        {next && next.location !== "—" ? (
          <TouchableOpacity
            onPress={() => openMaps(next)}
            accessibilityRole="link"
            className="min-h-[46px] flex-1 flex-row items-center justify-center gap-2 rounded-[8px] bg-surface"
          >
            <Icon name="pin" size={18} color="#1d4ed8" />
            <Text className="text-app-row font-semibold text-primary-hover">Directions</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          onPress={onWeek}
          accessibilityRole="button"
          className="min-h-[46px] flex-1 items-center justify-center rounded-[8px] border"
          style={{ borderColor: "rgba(255,255,255,0.65)" }}
        >
          <Text className="text-app-row font-semibold text-white">See the week</Text>
        </TouchableOpacity>
      </View>
    </Pool>
  );
}
