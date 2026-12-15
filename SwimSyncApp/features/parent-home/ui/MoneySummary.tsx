import React from "react";
import { View, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Surface } from "@/components/ui/Surface";
import type { useParentHome } from "../domain/useParentHome";
import { formatSgd } from "@/lib/money";

type Home = ReturnType<typeof useParentHome>;

const TABULAR = { fontVariant: ["tabular-nums" as const] };

export function MoneySummary(p: Pick<Home, "totalOutstanding" | "creditBalance">) {
  const { totalOutstanding, creditBalance } = p;
  return (
    <>
      {totalOutstanding > 0 && (
        <View className="mb-3 rounded-card border p-4 bg-status-warning-bg border-status-warning-border">
          <View className="flex-row items-center gap-2 mb-1">
            <Ionicons name="time-outline" size={18} color="#92400e" />
            <Text className="text-body font-semibold text-status-warning-text">
              Outstanding Payment
            </Text>
          </View>
          <Text className="text-display font-semibold text-ink" style={TABULAR}>
            {formatSgd(totalOutstanding)}
          </Text>
          <Text className="text-body-secondary text-ink-secondary mt-0.5">
            Across all children — tap an invoice to pay
          </Text>
        </View>
      )}

      {creditBalance > 0 && (
        <Surface className="mb-3">
          <View className="flex-row items-center gap-2 mb-1">
            <Ionicons name="wallet-outline" size={18} color="#525252" />
            <Text className="text-body font-semibold text-ink-secondary">
              Credit Balance
            </Text>
          </View>
          <Text className="text-display font-semibold text-ink" style={TABULAR}>
            {formatSgd(creditBalance)}
          </Text>
          <Text className="text-body-secondary text-ink-secondary mt-0.5">
            Will be applied to your next invoice automatically
          </Text>
        </Surface>
      )}
    </>
  );
}
