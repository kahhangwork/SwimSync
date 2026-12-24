export type ProgressChild = {
  id: string;
  name: string;
  firstName: string;
  about: string;
  level: string | null;
  classLines: string[];
  lastUpdate: string;
  late: { label: string; tone: "warning" | "neutral" } | null;
  canWrite: boolean;
  needsReview: boolean;
};

export type Loaded = "loading" | "failed" | "ready";

export type SkillCount = { status: Loaded; done: number; total: number };

export type WritingBox = {
  child: ProgressChild;
  change: { id: string; version: number; words: string } | null;
  last: { when: string; words: string } | null;
};

