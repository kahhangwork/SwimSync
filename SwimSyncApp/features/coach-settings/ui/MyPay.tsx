import React, { useState } from "react";
import { Text, View } from "react-native";
import { KeyValue, ListRow, RowCard } from "@/components/ui/ListRow";
import { Sheet } from "@/components/ui/Sheet";
import { Tag } from "@/components/ui/Tag";
import { breakdownFor, describeLessons, formatPeriod } from "@/lib/payoutBreakdown";
import { formatSgd } from "@/lib/money";
import type { useMyPay } from "../domain/useMyPay";

type Pay = ReturnType<typeof useMyPay>;

const TABULAR = { fontVariant: ["tabular-nums" as const] };

export function MyPay(p: Pick<Pay, "myPayouts" | "breakdowns" | "rates" | "failed" | "linesFailed">) {
  const { myPayouts, breakdowns, rates, failed, linesFailed } = p;
  const [openId, setOpenId] = useState<string | null>(null);
  const open = myPayouts.find((pay) => pay.id === openId);
  if (failed) {
    return <Text className="text-app-row text-ink-secondary">Your pay could not be loaded. Open this page again to retry.</Text>;
  }
  if (myPayouts.length === 0) return null;
  const sheet = open ? breakdownFor(breakdowns, open.id) : null;
  const rate = open ? rates.get(open.id) : undefined;
  return (
    <View>
      <Text className="mb-2 text-app-section font-semibold text-ink">My pay</Text>
      <RowCard>
        {myPayouts.map((pay, i) => {
          const b = breakdownFor(breakdowns, pay.id);
          const paid = pay.status === "paid";
          return (
            <ListRow
              key={pay.id}
              title={formatPeriod(pay.period_month)}
              lines={[b.lessons > 0 ? describeLessons(b.lessons) : null]}
              last={i === myPayouts.length - 1}
              onPress={() => setOpenId(pay.id)}
              end={
                <View className="items-end">
                  <Text className="text-app-row font-semibold text-ink" style={TABULAR}>{formatSgd(pay.gross_amount)}</Text>
                  <Tag label={paid ? "Paid" : "Draft"} tone={paid ? "success" : "neutral"} className="self-end" />
                </View>
              }
            />
          );
        })}
      </RowCard>
      {open && sheet ? (
        <Sheet
          title={formatPeriod(open.period_month)}
          sub={open.status === "paid" ? "Paid" : "Draft. May still change until it's paid."}
          onClose={() => setOpenId(null)}
        >
          {sheet.lessons > 0 ? <KeyValue name={`${describeLessons(sheet.lessons)}${rate ? ` at ${formatSgd(rate)}` : ""}`} value={formatSgd(sheet.lessonTotal)} /> : null}
          {sheet.adjustments.map((a) => (
            <KeyValue key={a.period ?? "unknown"} name={`Change for ${formatPeriod(a.period)}`} value={formatSgd(a.amount)} />
          ))}
          {linesFailed ? (
            <Text className="py-2.5 text-app-sub text-status-warning-text">The lessons behind this total could not be loaded. Open this page again to retry.</Text>
          ) : null}
          <KeyValue name="Total" value={formatSgd(open.gross_amount)} last />
        </Sheet>
      ) : null}
    </View>
  );
}
