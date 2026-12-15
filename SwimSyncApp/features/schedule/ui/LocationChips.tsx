import React from "react";
import { Text, ScrollView, TouchableOpacity } from "react-native";
import type { useScheduleSections } from "../domain/useScheduleSections";

type Sections = ReturnType<typeof useScheduleSections>;

export function LocationChips(p: Pick<Sections, "scheduleLocationOpts" | "effLocationFilter" | "setLocationFilter">) {
  const { scheduleLocationOpts, effLocationFilter, setLocationFilter } = p;
  return (
    <>
      {scheduleLocationOpts.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2 pb-1 items-start"
          className="mb-5 -mx-1 px-1 flex-grow-0"
        >
          {[{ id: "", name: "All locations" }, ...scheduleLocationOpts].map((opt) => {
            const active = effLocationFilter === opt.id;
            return (
              <TouchableOpacity
                key={opt.id || "all"}
                onPress={() => setLocationFilter(opt.id)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                aria-pressed={active}
                className={`min-h-11 justify-center rounded-control border px-3.5 ${
                  active ? "bg-selected border-border-strong" : "bg-surface border-border"
                }`}
              >
                <Text
                  className={`text-body ${
                    active ? "font-semibold text-ink" : "font-medium text-ink-secondary"
                  }`}
                >
                  {opt.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}
    </>
  );
}
