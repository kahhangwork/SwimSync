export type StepKey =
  | "name"
  | "locations"
  | "classTypes"
  | "coaches"
  | "classes"
  | "paynow"
  | "trialPrices"
  | "levels"
  | "packages"
  | "joinCode";

export type StepStatus = "done" | "todo" | "notUsed" | "failed" | "hidden";

export type SetupStep = {
  key: StepKey;
  title: string;
  optional: boolean;
  href: string | null;
  status: StepStatus;
  detail: string | null;
};
