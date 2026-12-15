import React from "react";
import { Text } from "react-native";
import { Surface } from "@/components/ui/Surface";
import type { usePayNow } from "../domain/usePayNow";
import { formatSgd } from "@/lib/money";

type PayNow = ReturnType<typeof usePayNow>;

export function AmountBanner(p: Pick<PayNow, "netAmount" | "billingMonth" | "packageName">) {
  const { netAmount, billingMonth, packageName } = p;
  if (netAmount === null) return null;
  return (
    <Surface className="w-full mb-3 items-center">
      <Text className="text-body-secondary text-ink-secondary">To pay</Text>
      <Text
        className="text-display font-semibold text-ink mt-0.5"
        style={{ fontVariant: ["tabular-nums"] }}
      >
        {formatSgd(netAmount)}
      </Text>
      {billingMonth && (
        <Text className="text-body-secondary text-ink-secondary mt-1">{billingMonth}</Text>
      )}
      {packageName && (
        <Text className="text-body-secondary text-ink-secondary mt-1">{packageName}</Text>
      )}
    </Surface>
  );
}
