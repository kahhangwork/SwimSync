
export type ScheduleLesson = {
  classId: string;
  date: string;
  startTime: string;
  [key: string]: unknown;
};

export type DayGroup<T> = { date: string; items: T[] };

export type WeekBuckets<T> = {
  today: T[];
  comingUp: DayGroup<T>[];
  done: DayGroup<T>[];
};

function byStartTime<T extends ScheduleLesson>(a: T, b: T): number {
  return a.startTime.localeCompare(b.startTime);
}

function groupByDate<T extends ScheduleLesson>(
  lessons: T[],
  datesAscending: boolean
): DayGroup<T>[] {
  const byDate = new Map<string, T[]>();
  for (const l of lessons) {
    const bucket = byDate.get(l.date);
    if (bucket) bucket.push(l);
    else byDate.set(l.date, [l]);
  }
  const dates = [...byDate.keys()].sort();
  if (!datesAscending) dates.reverse();
  return dates.map((date) => ({
    date,
    items: [...(byDate.get(date) ?? [])].sort(byStartTime),
  }));
}

export function bucketWeek<T extends ScheduleLesson>(
  lessons: readonly T[],
  today: string
): WeekBuckets<T> {
  const todays: T[] = [];
  const future: T[] = [];
  const past: T[] = [];

  for (const l of lessons) {
    if (l.date === today) todays.push(l);
    else if (l.date > today) future.push(l);
    else past.push(l);
  }

  return {
    today: [...todays].sort(byStartTime),
    comingUp: groupByDate(future, true),
    done: groupByDate(past, false),
  };
}
