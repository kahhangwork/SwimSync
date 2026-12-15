import React from "react";
import { ScrollView, SafeAreaView } from "react-native";
import { useInvoiceDetail } from "@/features/invoice-detail/domain/useInvoiceDetail";
import { statusLabelOf } from "@/features/invoice-detail/domain/invoiceDetailFormat";
import { LoadingView } from "@/features/invoice-detail/ui/LoadingView";
import { NotFoundView } from "@/features/invoice-detail/ui/NotFoundView";
import { Header } from "@/features/invoice-detail/ui/Header";
import { SummaryCard } from "@/features/invoice-detail/ui/SummaryCard";
import { LineItemsCard } from "@/features/invoice-detail/ui/LineItemsCard";
import { CreditNotesCard } from "@/features/invoice-detail/ui/CreditNotesCard";
import { PayActions } from "@/features/invoice-detail/ui/PayActions";

export default function InvoiceDetailScreen() {
  const { invoice, loading, claiming, claimPaid } = useInvoiceDetail();

  if (loading) {
    return <LoadingView />;
  }

  if (!invoice) {
    return <NotFoundView />;
  }

  const statusLabel = statusLabelOf(invoice);

  return (
    <SafeAreaView className="flex-1 bg-ground">
      <Header statusLabel={statusLabel} />

      <ScrollView
        contentContainerClassName="px-5 pb-10 gap-3"
        showsVerticalScrollIndicator={false}
      >
        <SummaryCard invoice={invoice} />

        <PayActions invoice={invoice} claiming={claiming} claimPaid={claimPaid} />

        <LineItemsCard invoice={invoice} />

        <CreditNotesCard invoice={invoice} />
      </ScrollView>
    </SafeAreaView>
  );
}
