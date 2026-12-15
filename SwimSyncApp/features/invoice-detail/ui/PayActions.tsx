import React from "react";
import { View, Text } from "react-native";
import { router } from "expo-router";
import { Button } from "@/components/ui/Button";
import type { InvoiceDetail } from "../types";

export function PayActions(p: { invoice: InvoiceDetail; claiming: boolean; claimPaid: () => void }) {
  const { invoice, claiming, claimPaid } = p;
  if (invoice.status !== "outstanding") return null;
  return (
    <View>
      <Button
        label="Pay via PayNow QR"
        onPress={() =>
          router.push(
            `/(parent)/billing/paynow?invoiceId=${invoice.id}&coachId=${invoice.coach_id ?? ""}`
          )
        }
      />
      {invoice.paid_claimed_at ? (
        <Text className="text-body-secondary text-ink-secondary text-center mt-3">
          You've told your coach this is paid — they'll confirm it.
        </Text>
      ) : (
        <Button
          variant="link"
          label={claiming ? "Saving…" : "I've paid"}
          onPress={claimPaid}
          className="items-center"
        />
      )}
    </View>
  );
}
