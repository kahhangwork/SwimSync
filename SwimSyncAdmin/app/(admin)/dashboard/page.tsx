"use client";

import { PageHeader } from "@/components/PageHeader";
import { useDashboardAccess } from "./domain/useDashboardAccess";
import { useFreshness } from "./domain/useFreshness";
import { useJoinCode } from "./domain/useJoinCode";
import { useToday } from "./domain/useToday";
import { useTodos } from "./domain/useTodos";
import { JoinCodeRow } from "./ui/JoinCodeRow";
import { OverviewRow } from "./ui/OverviewRow";
import { TodayCard } from "./ui/TodayCard";
import { TodoCard } from "./ui/TodoCard";

export default function DashboardPage() {
  const access = useDashboardAccess();
  const tick = useFreshness();
  const todos = useTodos(access, tick);
  const { today, overview, dateLabel } = useToday(access, tick);
  const join = useJoinCode(access);

  return (
    <div>
      <PageHeader title="Dashboard" />

      <div className="space-y-4">
        <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
          <TodoCard state={todos} />
          <TodayCard today={today} dateLabel={dateLabel} />
        </div>

        <OverviewRow overview={overview} />

        {join.tenant && (
          <JoinCodeRow
            code={join.tenant.join_code}
            copy={join.copy}
            onCopy={join.copyCode}
            showSettings={access.allowed("profile")}
          />
        )}
      </div>
    </div>
  );
}
