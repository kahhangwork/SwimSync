import { Redirect, useLocalSearchParams } from "expo-router";

export default function InvoiceAddress() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Redirect href={{ pathname: "/(parent)/billing", params: { invoice: id } }} />;
}
