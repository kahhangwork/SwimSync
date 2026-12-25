import type { AdminArea } from "@/lib/permissions";
import type { Tone } from "@/components/ui/Tag";

export type Waiting = { count: number; names: string[] } | null;

export type TodoKey = "unmarked" | "billing" | "overdue" | "claimed" | "claimedPackages" | "claims" | "unassigned" | "packages" | "misses" | "progress";

export type Todo = {
  key: TodoKey;
  count: number | null;
  title: string;
  detail: string;
  tone: Tone;
  action: string;
  href: string;
};

export type TodoList = { todos: Todo[]; unchecked: string[]; checking: string[] };

export type TodoArea = Extract<AdminArea, "operations" | "billing" | "packages">;

export type TodayLesson = {
  key: string;
  href: string;
  title: string;
  colour: string | null;
  time: string;
  children: string;
  status: string;
  tone: Tone;
  left: number;
  width: number;
  row: number;
};

export type CoachLane = { key: string; coach: string; rows: number; lessons: TodayLesson[] };

export type TodayBoard = { lanes: CoachLane[]; hours: { label: string; left: number }[]; minWidth: number };

export type ToCome = { amount: number; families: number };

export type NextLessons = { date: string; lessons: number; swimmers: number };

export type MoneyState =
  | { status: "none" }
  | { status: "failed" }
  | { status: "ready"; month: string; collected: number; billed: number; toCome: ToCome | null };
