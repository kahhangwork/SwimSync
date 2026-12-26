"use client";

import { PageHeader } from "@/components/PageHeader";
import { useCoverage, useCoverageRefresh } from "./domain/useCoverage";
import { useDashboardAccess } from "./domain/useDashboardAccess";
import { useFreshness } from "./domain/useFreshness";
import { useMoney } from "./domain/useMoney";
import { useSetupCard } from "./domain/useSetupCard";
import { useToday } from "./domain/useToday";
import { useTodos } from "./domain/useTodos";
import { MoneyCard } from "./ui/MoneyCard";
import { SetupCard } from "./ui/SetupCard";
import { TodayCard } from "./ui/TodayCard";
import { TodoCard } from "./ui/TodoCard";

export default function DashboardPage() {
  const access = useDashboardAccess();
  const { changes, refresh } = useCoverageRefresh();
  const tick = useFreshness() + changes;
  const coverage = useCoverage(access, tick, refresh);
  const todos = useTodos(access, tick, coverage);
  const today = useToday(access, tick);
  const money = useMoney(access, tick);
  const setup = useSetupCard(tick);

  return (
    <div>
      <PageHeader title="Home" note={today.dateLabel} />

      <div className="space-y-4">
        <TodayCard today={today.today} />

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <div className="min-w-0 lg:flex-[1.65]">
            <TodoCard state={todos} coverage={coverage} />
          </div>
          <div className="flex min-w-0 flex-col gap-4 empty:hidden lg:flex-1">
            <MoneyCard state={money} />
            <SetupCard steps={setup} />
          </div>
        </div>
      </div>
    </div>
  );
}
