import React from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import StatusBadge from "@/components/StatusBadge";
import { dueLine, invoiceTag } from "@/lib/invoiceTag";
import { Surface } from "@/components/ui/Surface";
import { Button } from "@/components/ui/Button";
import { invoiceLabel } from "@/lib/invoiceLabel";
import { formatBillingMonth } from "../domain/billingFormat";
import type { useBilling } from "../domain/useBilling";
import { formatSgd } from "@/lib/money";

type Billing = ReturnType<typeof useBilling>;

const TABULAR = { fontVariant: ["tabular-nums" as const] };

function MoneyRow({ label, amount, strong = false }: { label: string; amount: string; strong?: boolean }) {
  return (
    <View className="flex-row justify-between">
      <Text className={strong ? "text-body font-semibold text-ink" : "text-body text-ink-secondary"}>
        {label}
      </Text>
      <Text className={strong ? "text-body font-semibold text-ink" : "text-body text-ink"} style={TABULAR}>
        {amount}
      </Text>
    </View>
  );
}

export function InvoicesTab(p: Pick<Billing, "invoices" | "claimPaid" | "claimingId">) {
  const { invoices, claimPaid, claimingId } = p;
  return (
    <>
      {
        invoices.length === 0 ? (
          <View className="items-center py-16">
            <Ionicons name="receipt-outline" size={40} color="#6b6b6b" />
            <Text className="text-body text-ink-secondary mt-3">No invoices yet</Text>
          </View>
        ) : (
          invoices.map((inv) => {
            const outstanding = inv.status === "outstanding";
            const due = dueLine(inv);
            return (
            <Surface key={inv.id}>
              <TouchableOpacity
                onPress={() => router.push(`/(parent)/billing/invoice/${inv.id}`)}
                activeOpacity={0.8}
              >
                <View className="flex-row items-start justify-between gap-3 mb-3">
                  <View className="flex-1">
                    <Text className="text-headline font-semibold text-ink">
                      {formatBillingMonth(inv.billing_month)}
                    </Text>
                    <Text className="text-body-secondary text-ink-secondary mt-0.5">
                      {inv.business_name}
                    </Text>
                    <Text selectable className="text-label text-ink-muted mt-0.5">
                      {invoiceLabel(inv)}
                    </Text>
                  </View>
                  <StatusBadge status={invoiceTag(inv)} size="sm" />
                </View>

                <View className="gap-1">
                  <MoneyRow label="Lessons" amount={formatSgd(inv.gross_amount)} />
                  {inv.package_applied > 0 && (
                    <MoneyRow label="Package" amount={`−${formatSgd(inv.package_applied)}`} />
                  )}
                  {inv.credit_applied > 0 && (
                    <MoneyRow label="Credit" amount={`−${formatSgd(inv.credit_applied)}`} />
                  )}
                  <View className="pt-2 mt-1 border-t border-divider">
                    <MoneyRow
                      label={outstanding ? "To pay" : "Total"}
                      amount={formatSgd(inv.net_amount)}
                      strong
                    />
                    {due && (
                      <Text
                        className={`text-label text-right mt-1 ${
                          due.overdue ? "font-semibold text-status-danger-text" : "text-ink-muted"
                        }`}
                      >
                        {due.text}
                      </Text>
                    )}
                  </View>
                </View>

                <View className="flex-row items-center justify-end mt-3 gap-1">
                  <Text className="text-body-secondary font-semibold text-primary">View Details</Text>
                  <Ionicons name="chevron-forward" size={14} color="#2563eb" />
                </View>
              </TouchableOpacity>

              {outstanding && (
                <View className="mt-3 border-t border-divider pt-3">
                  <Button
                    label="Pay via PayNow"
                    onPress={() =>
                      router.push(
                        `/(parent)/billing/paynow?invoiceId=${inv.id}`
                      )
                    }
                  />
                  {inv.paid_claimed_at ? (
                    <Text className="text-body-secondary text-ink-secondary text-center mt-3">
                      You&apos;ve told your coach this is paid — they&apos;ll
                      confirm it.
                    </Text>
                  ) : (
                    <Button
                      variant="link"
                      label={claimingId === inv.id ? "Saving…" : "I've paid"}
                      onPress={() => claimPaid(inv)}
                      className="items-center"
                    />
                  )}
                </View>
              )}
            </Surface>
            );
          })
        )
      }
    </>
  );
}
