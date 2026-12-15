import React from "react";
import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator } from "react-native";
import type { useParentAttendance } from "../domain/useParentAttendance";

type Att = ReturnType<typeof useParentAttendance>;

export function ChildSelector(p: Pick<Att, "loadingChildren" | "children" | "selectedChildId" | "setSelectedChildId">) {
  const { loadingChildren, children, selectedChildId, setSelectedChildId } = p;
  return (
    <>
      {loadingChildren ? (
        <View className="px-5 mb-3">
          <ActivityIndicator size="small" color="#2563eb" />
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="flex-grow-0"
          contentContainerClassName="px-5 gap-2 mb-3 items-start"
        >
          {children.map((child) => (
            <TouchableOpacity
              key={child.id}
              onPress={() => setSelectedChildId(child.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: selectedChildId === child.id }}
              aria-pressed={selectedChildId === child.id}
              className={`min-h-11 px-4 justify-center rounded-control border ${
                selectedChildId === child.id
                  ? "bg-selected border-border-strong"
                  : "bg-surface border-border"
              }`}
            >
              <Text
                className={`text-body ${
                  selectedChildId === child.id ? "font-semibold text-ink" : "font-medium text-ink-secondary"
                }`}
              >
                {child.full_name.split(" ")[0]}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </>
  );
}
