import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Icon, type IconName } from "@/components/ui/Icon";
import type { CoachWeek } from "../domain/useCoachWeek";
import { lessonCount } from "../domain/marks";

function Square(p: { icon: IconName; label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      onPress={p.onPress}
      disabled={p.disabled}
      accessibilityRole="button"
      accessibilityLabel={p.label}
      accessibilityState={{ disabled: !!p.disabled }}
      className={`h-[46px] w-[46px] items-center justify-center rounded-[8px] border border-border-strong bg-surface ${
        p.disabled ? "opacity-40" : ""
      }`}
    >
      <Icon name={p.icon} size={20} color="#0a0a0a" />
    </TouchableOpacity>
  );
}

export function WeekHeader(p: { w: CoachWeek; onFind: () => void }) {
  const { w, onFind } = p;
  return (
    <>
      <View className="flex-row items-center gap-3 px-5 pb-2.5 pt-6">
        <Text accessibilityRole="header" className="min-w-0 flex-1 text-app-title font-semibold text-ink">{w.title}</Text>
        <Square icon="find" label="Find a child" onPress={onFind} />
        <Square icon="back" label="Previous week" disabled={!w.canGoBack} onPress={() => w.move(-1)} />
        <Square icon="next" label="Next week" disabled={!w.canGoOn} onPress={() => w.move(1)} />
      </View>
      <View testID="week-days" aria-busy={w.loading} className="flex-row gap-1 border-b border-border bg-surface px-5 pb-3.5 pt-3">
        {w.days.map((d, i) => {
          const on = w.day === i;
          return (
            <TouchableOpacity
              key={d.date}
              onPress={() => w.setDay(i)}
              accessibilityRole="button"
              accessibilityLabel={`${d.word} ${d.number}, ${lessonCount(d.lessons)}`}
              accessibilityState={{ selected: on }}
              aria-pressed={on}
              className={`min-h-[62px] flex-1 items-center justify-center rounded-[9px] ${on ? "bg-primary" : ""}`}
            >
              <Text className={`text-label font-medium ${on ? "text-white" : "text-ink-secondary"}`}>{d.word}</Text>
              <Text className={`my-0.5 text-[18px] font-semibold leading-[22px] ${on ? "text-white" : "text-ink"}`}>{d.number}</Text>
              <Text className={`text-label font-medium ${on ? "text-white" : "text-ink-secondary"}`}>
                {d.lessons > 0 ? d.lessons : " "}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </>
  );
}
