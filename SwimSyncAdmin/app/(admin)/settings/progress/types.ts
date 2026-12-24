export type ScheduleUnit = "week" | "month";

export type CoachLoad = { name: string; children: number };

export type ProgressSchedule = {
  on: boolean;
  every: number | null;
  unit: ScheduleUnit;
  coaches: CoachLoad[];
};
