import React from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { NoteBox } from "@/components/ui/NoteBox";
import { Surface } from "@/components/ui/Surface";
import { formatTime } from "../domain/scheduleFormat";
import { shortDay } from "../domain/todayView";
import { usePresenceQuestions } from "../domain/usePresenceQuestions";

export function PresenceQuestions({ refresh }: { refresh: number }) {
  const { questions, failed, saving, answer, retry } = usePresenceQuestions(refresh);
  return (
    <>
      {failed ? (
        <NoteBox tone="warning" title="Could not check if you need to answer for a lesson">
          <Button variant="link" label="Check again" onPress={retry} />
        </NoteBox>
      ) : null}
      {questions.map((q) => {
        const lesson = `${shortDay(q.session_date)}, ${formatTime(q.start_time)}, ${q.class_title}`;
        return (
          <Surface key={q.session_id} className="mb-3.5" testID={`presence-${q.session_id}`}>
            <Text className="text-app-row font-semibold text-ink">Were you there for this lesson?</Text>
            <Text className="text-app-row text-ink">{lesson}</Text>
            <Text className="mb-3 text-app-sub text-ink-secondary">
              {q.rained ? "It was rained out." : "No child came."} You are paid only if you were there.
            </Text>
            <View className="flex-row gap-2.5">
              <Button variant="secondary" label="Yes" className="flex-1" accessibilityLabel={`Yes, I was there: ${lesson}`} disabled={saving !== null} onPress={() => answer(q, true)} />
              <Button variant="secondary" label="No" className="flex-1" accessibilityLabel={`No, I wasn't there: ${lesson}`} disabled={saving !== null} onPress={() => answer(q, false)} />
            </View>
          </Surface>
        );
      })}
    </>
  );
}
