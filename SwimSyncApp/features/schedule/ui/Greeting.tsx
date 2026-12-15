import React from "react";
import { View, Text } from "react-native";
import { greetingFor } from "@/lib/timeOfDay";
import { coachTitle } from "../domain/scheduleFormat";
import type { useWeek } from "../domain/useWeek";
import type { useScheduleLoad } from "../domain/useScheduleLoad";

type Week = ReturnType<typeof useWeek>;
type Load = ReturnType<typeof useScheduleLoad>;

export function Greeting(p: Pick<Load, "session"> & Pick<Week, "todayStr" | "nowMins">) {
  const { session, todayStr, nowMins } = p;
  return (
    <>
      <View className="mb-5">
        <Text className="text-body-secondary text-ink-secondary">{greetingFor(nowMins)},</Text>
        <Text className="text-display font-semibold text-ink">
          {coachTitle(session?.fullName)}
        </Text>
        <Text className="text-body-secondary text-ink-secondary mt-0.5">{todayStr}</Text>
      </View>
    </>
  );
}
