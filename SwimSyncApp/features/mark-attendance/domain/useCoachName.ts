import { useAppStore } from "@/store/useAppStore";
import { coachTitle } from "./scheduleFormat";

export function useCoachName(): string {
  const session = useAppStore((s) => s.session);
  return coachTitle(session?.fullName);
}
