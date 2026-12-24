import { Redirect, useLocalSearchParams } from "expo-router";

export default function PayNowAddress() {
  const { invoiceId, packageId } = useLocalSearchParams<{ invoiceId?: string; packageId?: string }>();
  const params = packageId ? { payPackage: packageId } : invoiceId ? { payInvoice: invoiceId } : {};
  return <Redirect href={{ pathname: "/(parent)/billing", params }} />;
}
