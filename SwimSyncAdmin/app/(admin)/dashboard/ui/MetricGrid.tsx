import { Users, UserX, Receipt, FileText, UserCog, Layers } from "lucide-react";
import { MetricCard } from "@/components/MetricCard";
import { inactiveLabel } from "@/lib/studentCounts";
import type { Metrics } from "../types";

type Props = {
  metrics: Metrics | null;
  loading: boolean;
  showBilling?: boolean;
};

export function MetricGrid({ metrics, loading, showBilling = true }: Props) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
      <MetricCard
        title="Active Students"
        value={loading ? "—" : metrics?.activeStudents ?? 0}
        icon={Users}
        subtitle={inactiveLabel(metrics?.inactiveStudents ?? 0)}
      />
      <MetricCard
        title="Unassigned Children"
        value={loading ? "—" : metrics?.unassignedCount ?? 0}
        icon={UserX}
      />
      {showBilling && (<>
      <MetricCard
        title="Outstanding Invoices"
        value={loading ? "—" : metrics?.outstandingInvoices ?? 0}
        icon={Receipt}
        subtitle={
          !loading && (metrics?.overdueInvoices ?? 0) > 0
            ? `${metrics!.overdueInvoices} overdue`
            : undefined
        }
      />
      <MetricCard
        title="Credit Notes"
        value={loading ? "—" : metrics?.totalCreditNotes ?? 0}
        icon={FileText}
      />
      </>)}
      <MetricCard
        title="Active Coaches"
        value={loading ? "—" : metrics?.totalCoaches ?? 0}
        icon={UserCog}
      />
      <MetricCard
        title="Active Classes"
        value={loading ? "—" : metrics?.totalClasses ?? 0}
        icon={Layers}
      />
    </div>
  );
}
