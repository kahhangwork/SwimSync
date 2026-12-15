import React, { useCallback } from "react";
import { View, ScrollView, SafeAreaView, ActivityIndicator } from "react-native";
import { useFocusEffect } from "expo-router";
import { useBilling } from "@/features/billing/domain/useBilling";
import { useTabParam } from "@/features/billing/domain/useTabParam";
import { Header } from "@/features/billing/ui/Header";
import { Tabs } from "@/features/billing/ui/Tabs";
import { InvoicesTab } from "@/features/billing/ui/InvoicesTab";
import { PackagesTab } from "@/features/billing/ui/PackagesTab";
import { CreditNotesTab } from "@/features/billing/ui/CreditNotesTab";

export default function BillingScreen() {
  const {
    activeTab,
    setActiveTab,
    invoices,
    creditNotes,
    packages,
    products,
    requestingId,
    packageError,
    loading,
    claimingId,
    claimPaid,
    loadData,
    requestPackage,
    cancelRequest,
    familyChildren,
  } = useBilling();
  useTabParam(setActiveTab);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  return (
    <SafeAreaView className="flex-1 bg-ground">
      <Header />

      <Tabs activeTab={activeTab} setActiveTab={setActiveTab} />

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#2563eb" />
        </View>
      ) : (
        <ScrollView
          contentContainerClassName="px-5 pb-10 gap-3"
          showsVerticalScrollIndicator={false}
        >
          {activeTab === "Invoices" ? (
            <InvoicesTab invoices={invoices} claimPaid={claimPaid} claimingId={claimingId} />
          ) : activeTab === "Packages" ? (
            <PackagesTab packageError={packageError} packages={packages} products={products} requestingId={requestingId} requestPackage={requestPackage} cancelRequest={cancelRequest} familyChildren={familyChildren} />
          ) : (
            <CreditNotesTab creditNotes={creditNotes} />
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
