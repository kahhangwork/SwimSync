
import { ScrollView } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { usePublicInvoice } from "@/features/public-invoice/domain/usePublicInvoice";
import { LinkNotOpened } from "@/components/LinkNotOpened";
import { LoadingView } from "@/features/public-invoice/ui/LoadingView";
import { NotFoundView } from "@/features/public-invoice/ui/NotFoundView";
import { PageHeader } from "@/features/public-invoice/ui/PageHeader";
import { AmountCard } from "@/features/public-invoice/ui/AmountCard";
import { Footer } from "@/features/public-invoice/ui/Footer";

export default function PublicInvoicePage() {
  const { token } = useLocalSearchParams<{ token: string }>();
  return <PublicInvoice key={token} />;
}

function PublicInvoice() {
  const { state, retry, invoice, qrDataUrl, saveQr, claiming, claimPaid } = usePublicInvoice();

  if (state === "loading") {
    return <LoadingView />;
  }

  if (state === "failed") {
    return <LinkNotOpened retry={retry} />;
  }

  if (state === "not_found" || !invoice) {
    return <NotFoundView />;
  }

  const paid = invoice.status === "paid";
  const claimed = !paid && invoice.paid_claimed_at !== null;

  return (
    <ScrollView
      className="flex-1 bg-ground"
      contentContainerClassName="flex-grow px-5 py-10 max-w-xl w-full mx-auto"
    >
      <PageHeader invoice={invoice} />

      <AmountCard invoice={invoice} paid={paid} qrDataUrl={qrDataUrl} saveQr={saveQr} claimed={claimed} claiming={claiming} claimPaid={claimPaid} />

      <Footer />
    </ScrollView>
  );
}
