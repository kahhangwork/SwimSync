import React from "react";
import type { LessonSheets as Sheets } from "../domain/useLessonSheets";
import { ChildSheet } from "./ChildSheet";
import { LessonSheet } from "./LessonSheet";
import { MarkSheet } from "./MarkSheet";

export function LessonSheets(p: { sheets: Sheets; today: string; onSaved: () => Promise<void> }) {
  const { sheets: s, today, onSaved } = p;
  const from = s.child?.lesson ?? null;
  const open = from?.children.find((c) => c.id === s.child?.id);
  return (
    <>
      {s.lesson ? (
        <LessonSheet
          lesson={s.lesson}
          today={today}
          onChild={(id) => s.openChild(id, s.lesson)}
          onMark={() => s.lesson && s.openMarking(s.lesson)}
          onClose={s.closeLesson}
        />
      ) : null}
      {s.marking ? (
        <MarkSheet
          lesson={s.marking}
          onSaved={async () => {
            s.closeMarking();
            await onSaved();
          }}
          onChild={(id) => s.openChild(id, s.marking)}
          onClose={s.closeMarking}
        />
      ) : null}
      {s.child ? (
        <ChildSheet
          id={s.child.id}
          guest={open?.guest ? `${open.guest} in this lesson` : null}
          informed={Boolean(from?.told.includes(s.child.id) && !open?.status)}
          onClose={s.closeChild}
        />
      ) : null}
    </>
  );
}
