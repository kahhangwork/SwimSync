import React from "react";
import { View, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Surface } from "@/components/ui/Surface";
import { Tag } from "@/components/ui/Tag";
import {
  breakdownFor,
  describeAdjustment,
  describeLessons,
  formatPeriod,
} from "@/lib/payoutBreakdown";
import type { useMyPay } from "../domain/useMyPay";
import { formatSgd } from "@/lib/money";

type Pay = ReturnType<typeof useMyPay>;

const TABULAR = { fontVariant: ["tabular-nums" as const] };

export function PayoutCards(p: Pick<Pay, "myPayouts" | "breakdowns">) {
  const { myPayouts, breakdowns } = p;
  return (
    <View className="gap-3">
      {myPayouts.map((p) => {
        const b = breakdownFor(breakdowns, p.id);
        const paid = p.status === "paid";
        return (
          <Surface key={p.id}>
            <View className="flex-row items-start justify-between gap-3">
              <View className="flex-1 gap-1">
                <Text className="text-headline font-semibold text-ink">
                  {formatPeriod(p.period_month)}
                </Text>
                <Tag label={paid ? "Paid" : "Draft"} tone={paid ? "success" : "neutral"} />
              </View>
              <Text className="text-headline font-semibold text-ink" style={TABULAR}>
                {formatSgd(p.gross_amount)}
              </Text>
            </View>
            {!paid && (
              <Text className="text-body-secondary text-ink-secondary mt-2">
                May still change until it&apos;s paid.
              </Text>
            )}

            {b.lessons > 0 && (
              <Text className="text-body-secondary text-ink-secondary mt-2" style={TABULAR}>
                {describeLessons(b.lessons)} · {formatSgd(b.lessonTotal)}
              </Text>
            )}

            {b.adjustments.map((a) => (
              <View
                key={a.period ?? "unknown"}
                className="flex-row items-center gap-1.5 mt-2 rounded-control border border-status-info-border bg-status-info-bg px-2.5 py-1.5"
              >
                <Ionicons name="swap-horizontal-outline" size={14} color="#1e40af" />
                <Text className="text-body-secondary text-status-info-text flex-1">
                  Includes {describeAdjustment(a)}
                </Text>
              </View>
            ))}
          </Surface>
        );
      })}
    </View>
  );
}
