export const WEEKS_AHEAD = 4;
export const WEEKS_BACK = 5;
export const NEWEST_PROGRESS = 10;

export const MISSED_LESSON = {
  cost: "Free",
  charge: "No charge",
  fromPackage: (whose: string) => `Missed lessons don't use up ${whose}.`,
  billed: "Missed lessons aren't charged.",
  noNotice: "Missed without notice",
};
