
import { ScrollView } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { usePublicPackage } from "@/features/public-package/domain/usePublicPackage";
import { formatDate } from "@/features/public-package/domain/formatDate";
import { LinkNotOpened } from "@/components/LinkNotOpened";
import { LoadingView } from "@/features/public-package/ui/LoadingView";
import { NotFoundView } from "@/features/public-package/ui/NotFoundView";
import { PageHeader } from "@/features/public-package/ui/PageHeader";
import { OfferCard } from "@/features/public-package/ui/OfferCard";
import { Footer } from "@/features/public-package/ui/Footer";

export default function PublicPackagePage() {
  const { token } = useLocalSearchParams<{ token: string }>();
  return <PublicPackage key={token} />;
}

function PublicPackage() {
  const { state, retry, pkg, qrDataUrl, saveQr, claiming, claimPaid } = usePublicPackage();

  if (state === "loading") {
    return <LoadingView />;
  }

  if (state === "failed") {
    return <LinkNotOpened retry={retry} />;
  }

  if (state === "not_found" || !pkg) {
    return <NotFoundView />;
  }

  const active = pkg.status === "active";
  const pending = pkg.status === "pending";
  const claimed = pending && pkg.paid_claimed_at !== null;
  const validUntil = formatDate(pkg.valid_until_preview);
  const startDate = formatDate(pkg.start_date);

  return (
    <ScrollView
      className="flex-1 bg-ground"
      contentContainerClassName="flex-grow px-5 py-10 max-w-xl w-full mx-auto"
    >
      <PageHeader pkg={pkg} />

      <OfferCard pkg={pkg} startDate={startDate} validUntil={validUntil} active={active} pending={pending} qrDataUrl={qrDataUrl} saveQr={saveQr} claimed={claimed} claiming={claiming} claimPaid={claimPaid} />

      <Footer />
    </ScrollView>
  );
}
