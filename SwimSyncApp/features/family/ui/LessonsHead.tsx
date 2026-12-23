import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import type { Child } from "../types";
import type { useLessonFilter } from "../domain/useLessonFilter";
import { Choice, PageHead } from "./bits";

export function LessonsHead({ filter, people }: { filter: ReturnType<typeof useLessonFilter>; people: Child[] }) {
  const { past, setPast, who, setWho } = filter;
  return (
    <PageHead title="Lessons">
      <View accessibilityLabel="Which lessons" className="my-3.5 flex-row rounded-[9px] bg-selected p-[3px]">
        {[false, true].map((isPast) => {
          const on = past === isPast;
          return (
            <TouchableOpacity
              key={String(isPast)}
              onPress={() => setPast(isPast)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              aria-pressed={on}
              className={`min-h-11 flex-1 items-center justify-center rounded-[7px] ${on ? "bg-surface" : ""}`}
            >
              <Text className={`text-app-row ${on ? "font-semibold text-ink" : "font-medium text-ink-secondary"}`}>
                {isPast ? "Past" : "Coming up"}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {people.length > 1 ? (
        <View accessibilityLabel="Which child" className="flex-row flex-wrap gap-2.5">
          <Choice label="Everyone" on={who === null} onPress={() => setWho(null)} />
          {people.map((c) => (
            <Choice key={c.id} label={c.name} on={who === c.id} onPress={() => setWho(c.id)} />
          ))}
        </View>
      ) : null}
    </PageHead>
  );
}
