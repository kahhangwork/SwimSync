export type ScheduleUnit = "week" | "month";

export type Schedule = { every: number | null; unit: ScheduleUnit };

export type CoachLoad = { name: string; children: number };

export type ProgressSchedule = {
  schedule: string;
  whenOn: string;
  coaches: CoachLoad[];
};
