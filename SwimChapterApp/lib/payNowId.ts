import { selectPayNowProxy } from "./paynow";

export function payNowId(school: { paynow_uen: string | null; paynow_mobile: string | null }): string | null {
  const proxy = selectPayNowProxy(school);
  if (!proxy) return null;
  return proxy.type === "mobile" ? `+65 ${proxy.value}` : proxy.value;
}
