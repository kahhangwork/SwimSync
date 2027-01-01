import { InfoTip } from "@/components/ui/InfoTip";
import React from "react";
import { View, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Surface } from "@/components/ui/Surface";

export function PayNowQrCard({ hasPaynowId, canEditBilling }: { hasPaynowId: boolean; canEditBilling: boolean }) {
  return (
    <Surface className="mb-4">
      <View className="flex-row items-center gap-2 mb-3">
        <Ionicons name="qr-code-outline" size={20} color="#0a0a0a" />
        <Text className="shrink text-headline font-semibold text-ink">
          PayNow QR Code
        </Text>
        {hasPaynowId && <InfoTip about="PayNow QR Code" text="Parents get a QR with the amount and reference filled in." />}
      </View>

      {hasPaynowId ? (
        <View className="rounded-control border border-status-success-border bg-status-success-bg p-3">
          <Text className="text-body-secondary text-ink">Your PayNow ID is set.</Text>
        </View>
      ) : (
        <View className="rounded-control border border-status-warning-border bg-status-warning-bg p-3">
          <Text className="text-body-secondary text-ink">
            No PayNow ID set yet.{" "}
            {canEditBilling
              ? "Add and check your PayNow UEN or mobile in the admin panel (Settings → Invoices and PayNow)."
              : "Ask an admin who can edit billing to add one in the admin panel (Settings → Invoices and PayNow)."}{" "}
            Parents then get a QR with the amount and reference filled in.
          </Text>
        </View>
      )}
    </Surface>
  );
}
