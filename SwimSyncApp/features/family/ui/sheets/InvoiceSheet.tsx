import React from "react";
import { Text, View } from "react-native";
import { KeyValue } from "@/components/ui/ListRow";
import { Sheet } from "@/components/ui/Sheet";
import { formatSgd } from "@/lib/money";
import type { Credit, InvoiceDetail } from "../../types";
import { MISSED_LESSON } from "../../constants";
import { fullDate, listOf, markOf, shortDay } from "../../domain/format";
import { useInvoicePackages } from "../../domain/useInvoicePackages";
import { TABULAR } from "../bits";

const minus = (n: number) => formatSgd(-Math.abs(n));

function whereItWent(c: Credit) {
  const used = formatSgd(c.amount - c.left);
  if (c.left === c.amount) return `${formatSgd(c.amount)} comes off your next invoice`;
  return `${used} came off a later invoice${c.left > 0 ? `, ${formatSgd(c.left)} is still to come off` : ""}`;
}

export function InvoiceSheet({ invoice: d, school, onClose }: { invoice: InvoiceDetail; school: string | null; onClose: () => void }) {
  const packages = useInvoicePackages(d.lines.map((l) => l.id), d.packageApplied > 0);
  return (
    <Sheet title={d.title} sub={[d.reference, school].filter(Boolean).join(", ") || undefined} onClose={onClose}>
      {d.lines.map((l) => (
        <View key={l.id} className="flex-row justify-between gap-4 border-b border-divider py-2.5">
          <View className="min-w-0 flex-1">
            <Text className="text-app-row text-ink">{shortDay(l.date)}, {l.child}</Text>
            <Text className="text-app-sub text-ink-secondary">
              {[l.title, l.status === "present" ? null : l.status === "absent" ? MISSED_LESSON.noNotice : markOf(l.status).label, packages.has(l.id) ? `From ${packages.get(l.id)}` : null]
                .filter(Boolean)
                .join(". ")}
            </Text>
          </View>
          <Text className="text-app-row font-medium text-ink" style={TABULAR}>{formatSgd(l.amount)}</Text>
        </View>
      ))}
      {d.gross !== d.net ? <KeyValue name="Lessons" value={formatSgd(d.gross)} /> : null}
      {d.packageApplied > 0 ? <KeyValue name="Paid by package" value={minus(d.packageApplied)} /> : null}
      {d.referralDiscount > 0 ? <KeyValue name="Referral discount" value={minus(d.referralDiscount)} /> : null}
      {d.creditApplied > 0 ? (
        <KeyValue
          name="Credit"
          value={`${minus(d.creditApplied)}${d.creditsUsed.length > 0 ? `\nFrom ${listOf(d.creditsUsed.map((c) => (c.date ? shortDay(c.date) : c.child)))}` : ""}`}
        />
      ) : null}
      {d.adjustment !== 0 ? <KeyValue name="Change to an earlier bill" value={formatSgd(d.adjustment)} /> : null}
      <KeyValue name={d.paid || d.claimed ? "Total" : "To pay"} value={formatSgd(d.net)} last={!d.paid && !d.claimed && d.corrections.length === 0} />
      {d.paid ? <KeyValue name="Paid" value={d.paidOn ? fullDate(d.paidOn) : "Yes"} last={d.corrections.length === 0} /> : null}
      {d.claimed ? <KeyValue name="You said this is paid" value="The school is checking your payment" last={d.corrections.length === 0} /> : null}
      {d.corrections.map((c, i) => (
        <KeyValue
          key={c.id}
          name="Corrected"
          value={`${c.date ? `${shortDay(c.date)}, ` : ""}${whereItWent(c)}`}
          last={i === d.corrections.length - 1}
        />
      ))}
    </Sheet>
  );
}
