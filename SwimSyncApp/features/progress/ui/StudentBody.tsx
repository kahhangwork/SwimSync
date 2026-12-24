import React from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { NoteBox } from "@/components/ui/NoteBox";
import { Tag } from "@/components/ui/Tag";
import { Timeline } from "@/components/Timeline";
import type { ProgressChild, SkillCount } from "../types";
import type { StudentPage } from "../domain/useStudentPage";

export function StudentsLink({ onBack }: { onBack: () => void }) {
  return (
    <TouchableOpacity onPress={onBack} accessibilityRole="button" className="-ml-1.5 mt-3 min-h-11 flex-row items-center gap-1 self-start">
      <Icon name="back" size={20} color="#1d4ed8" />
      <Text className="text-app-row font-semibold text-primary-hover">Students</Text>
    </TouchableOpacity>
  );
}

function skillLine({ status, done, total }: SkillCount): string {
  if (status === "loading") return "";
  if (status === "failed") return "Skills could not be loaded";
  return total > 0 ? `${done} of ${total} skills done` : "No skills listed";
}

function LevelCard({ level, skills }: { level: string | null; skills: SkillCount }) {
  const counted = level !== null && skills.status === "ready" && skills.total > 0;
  return (
    <View className="mt-4 rounded-[12px] border border-border bg-surface p-4">
      <View className="flex-row flex-wrap items-center justify-between gap-x-3">
        <Text className="text-app-row font-semibold text-ink">{level ?? "No level yet"}</Text>
        {level ? <Text className="text-app-sub text-ink-secondary">{skillLine(skills)}</Text> : null}
      </View>
      {counted ? (
        <View aria-hidden className="mt-2 h-2 overflow-hidden rounded-[4px] bg-border">
          <View testID="skills-bar" className="h-2 bg-primary" style={{ width: `${(skills.done / skills.total) * 100}%` }} />
        </View>
      ) : null}
    </View>
  );
}

function Progress({ page }: { page: StudentPage }) {
  const { timeline, child } = page;
  if (timeline.status === "loading") return <ActivityIndicator color="#2563eb" accessibilityLabel="Loading progress" />;
  if (timeline.status === "failed") {
    return (
      <>
        <NoteBox tone="warning" title="Progress could not be loaded" detail="Check your connection and try again." />
        <Button variant="secondary" label="Try again" onPress={page.reloadTimeline} />
      </>
    );
  }
  if (timeline.entries.length === 0) return <Text className="text-app-row text-ink-secondary">Nothing yet.</Text>;
  return <Timeline entries={timeline.entries} onChange={child?.canWrite ? page.change : undefined} />;
}

function Child({ page, child }: { page: StudentPage; child: ProgressChild }) {
  return (
    <>
      <View className="mt-0.5 flex-row items-start gap-3">
        <Text accessibilityRole="header" className="min-w-0 flex-1 text-app-title font-semibold text-ink">{child.name}</Text>
        {child.late ? <Tag label={child.late.label} tone={child.late.tone} className="mt-1" /> : null}
      </View>
      <Text className="mt-[3px] text-app-sub text-ink-secondary">{child.about}</Text>
      <LevelCard level={child.level} skills={page.skills} />
      <Text accessibilityRole="header" className="mb-2 mt-[18px] text-app-section font-semibold text-ink">Progress</Text>
      <Progress page={page} />
    </>
  );
}

export function StudentBody({ page }: { page: StudentPage }) {
  const { status, child } = page;
  if (child) return <Child page={page} child={child} />;
  if (status === "loading") {
    return (
      <View className="items-center py-16">
        <ActivityIndicator size="large" color="#2563eb" accessibilityLabel="Loading" />
      </View>
    );
  }
  if (status === "failed") {
    return (
      <View className="mt-3">
        <NoteBox tone="warning" title="This child could not be loaded" detail="Check your connection and try again." />
        <Button variant="secondary" label="Try again" onPress={page.reload} />
      </View>
    );
  }
  return (
    <View className="mt-3">
      <NoteBox tone="neutral" icon="person" title="This child is not in your classes" detail="They may have moved to another class or left. Go back to see your students." />
    </View>
  );
}
