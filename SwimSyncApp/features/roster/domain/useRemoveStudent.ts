import { useState } from "react";
import { confirmAction } from "@/lib/confirm";
import { useAppStore } from "@/store/useAppStore";
import type { Student } from "@/features/roster/types";
import { removeStudentFromClass } from "@/features/roster/dao/roster.rpc";

export function useRemoveStudent(id: string, loadData: () => Promise<void>) {
  const [removingId, setRemovingId] = useState<string | null>(null);
  const showToast = useAppStore((s) => s.showToast);

  const handleRemove = (student: Student) => {
    confirmAction(
      "Remove from class?",
      `${student.full_name} will be removed from THIS class. Any other class they attend is untouched, and they return to the admin's unassigned list only if this was their last one. Lessons they have already attended are still billed, and their history is kept.`,
      async () => {
        setRemovingId(student.id);
        const { error } = await removeStudentFromClass(student.id, id);
        setRemovingId(null);
        if (error) {
          showToast(`Could not remove ${student.full_name}.`, "error");
          return;
        }
        showToast(`${student.full_name} removed from this class.`, "success");
        loadData();
      },
      "Remove"
    );
  };

  return { removingId, handleRemove };
}
