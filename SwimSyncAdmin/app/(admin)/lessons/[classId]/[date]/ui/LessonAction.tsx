import { Button } from "@/components/Button";
import type { LessonDetail } from "../domain/useLessonDetail";
import type { CancelLessonState } from "../domain/useCancelLesson";
import type { ClassInfo } from "../types";

export function LessonAction({ cls, ld, cx }: { cls: ClassInfo; ld: LessonDetail; cx: CancelLessonState }) {
  const { cancelled, notALesson, isFuture } = ld;
  const { cancelBusy, doRestoreLesson, setCancelError, setCancelOpen } = cx;

  if (cancelled) {
    return (
      <Button size="sm" variant="outline" data-testid="restore-lesson" onClick={doRestoreLesson} disabled={cancelBusy}>
        {cancelBusy ? "Restoring…" : "Restore this lesson"}
      </Button>
    );
  }
  if (notALesson || !isFuture || !cls.is_active) return null;
  return (
    <Button size="sm" variant="outline" data-testid="cancel-lesson" onClick={() => { setCancelError(null); setCancelOpen(true); }}>
      Cancel this lesson
    </Button>
  );
}
