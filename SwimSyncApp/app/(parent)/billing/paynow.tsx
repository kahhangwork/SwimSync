import React from "react";
import { View, SafeAreaView, ActivityIndicator } from "react-native";
import { usePayNow } from "@/features/paynow/domain/usePayNow";
import { Header } from "@/features/paynow/ui/Header";
import { AmountBanner } from "@/features/paynow/ui/AmountBanner";
import { QrCard } from "@/features/paynow/ui/QrCard";
import { Instructions } from "@/features/paynow/ui/Instructions";

export default function PayNowScreen() {
  const {
    netAmount,
    billingMonth,
    packageName,
    payee,
    loading,
    dynamicQr,
    reference,
    proxy,
    businessName,
    showPayableId,
    unconfigured,
  } = usePayNow();

  return (
    <SafeAreaView className="flex-1 bg-ground">
      <Header />

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#2563eb" />
        </View>
      ) : (
        <View className="flex-1 items-center px-5 pt-1">
          <AmountBanner netAmount={netAmount} billingMonth={billingMonth} packageName={packageName} />

          <QrCard businessName={businessName} dynamicQr={dynamicQr} payee={payee} showPayableId={showPayableId} proxy={proxy} netAmount={netAmount} reference={reference} unconfigured={unconfigured} />

          <Instructions unconfigured={unconfigured} showPayableId={showPayableId} reference={reference} dynamicQr={dynamicQr} />
        </View>
      )}
    </SafeAreaView>
  );
}
