import React from "react";
import type { Dispatch, SetStateAction } from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { Surface } from "@/components/ui/Surface";

export default function CoachesPresent(p: {
  readOnly: boolean;
  shadowsHere: { coach_id: string; name: string; present: boolean }[];
  setShadowsHere: Dispatch<SetStateAction<{ coach_id: string; name: string; present: boolean }[]>>;
}) {
  const { readOnly, shadowsHere, setShadowsHere } = p;
  return (
    <>
      {!readOnly && shadowsHere.length > 0 && (
        <Surface className="mt-2">
          <Text className="text-headline font-semibold text-ink">
            Coaches present
          </Text>
          <Text className="mt-0.5 text-body-secondary text-ink-secondary">
            Untick anyone who wasn&apos;t here — they won&apos;t be paid for
            this lesson.
          </Text>
          {shadowsHere.map((sh) => (
            <TouchableOpacity
              key={sh.coach_id}
              onPress={() =>
                setShadowsHere((prev) =>
                  prev.map((x) =>
                    x.coach_id === sh.coach_id
                      ? { ...x, present: !x.present }
                      : x
                  )
                )
              }
              className="mt-1 min-h-11 flex-row items-center"
            >
              <View
                className={
                  sh.present
                    ? "h-5 w-5 items-center justify-center rounded-tag border bg-ink border-ink"
                    : "h-5 w-5 items-center justify-center rounded-tag border bg-surface border-border-strong"
                }
              >
                {sh.present && (
                  <Text className="text-label font-semibold text-white">✓</Text>
                )}
              </View>
              <Text
                className={
                  sh.present ? "ml-2.5 text-body text-ink" : "ml-2.5 text-body text-ink-muted"
                }
              >
                {sh.name}
              </Text>
              <Text className="ml-1 text-label text-ink-muted">· shadowing</Text>
            </TouchableOpacity>
          ))}
        </Surface>
      )}
    </>
  );
}
