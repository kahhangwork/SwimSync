
const PROXY_TYPE = { mobile: "0", uen: "2" } as const;

export type PayNowProxyType = keyof typeof PROXY_TYPE;

export interface PayNowPayloadOpts {
  proxyType: PayNowProxyType;
  proxyValue: string;
  amount: number;
  merchantName: string;
  reference: string;
  expiry?: string;
}

function tlv(tag: string, value: string): string {
  if (value.length > 99) throw new Error(`paynow: tag ${tag} value too long`);
  return tag + String(value.length).padStart(2, "0") + value;
}

export function crc16(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function plainLetters(text: string): string {
  return text.replace(/[\u2018\u2019]/g, "'").normalize("NFKD").replace(/[^\x20-\x7e]/g, "").trim();
}

export function buildPayNowPayload(opts: PayNowPayloadOpts): string {
  const { proxyType, amount, merchantName, reference, expiry } = opts;
  const proxyValue = opts.proxyValue.trim();

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error(`paynow: refusing amount ${amount}`);
  }
  if (proxyType === "mobile" && !/^\d{8}$/.test(proxyValue)) {
    throw new Error("paynow: mobile proxy must be exactly 8 digits (stored bare)");
  }
  if (proxyType === "uen" && proxyValue === "") {
    throw new Error("paynow: blank UEN");
  }
  const ref = reference.trim();
  if (ref.length < 1 || ref.length > 25) {
    throw new Error("paynow: reference must be 1-25 chars (EMV Tag 62 limit)");
  }
  if (merchantName.trim() === "") throw new Error("paynow: blank merchant name");
  const name = plainLetters(merchantName).slice(0, 25).trim() || "NA";
  if (expiry !== undefined && !/^\d{8}$/.test(expiry)) {
    throw new Error("paynow: expiry must be YYYYMMDD");
  }

  const account =
    tlv("00", "SG.PAYNOW") +
    tlv("01", PROXY_TYPE[proxyType]) +
    tlv("02", proxyType === "mobile" ? `+65${proxyValue}` : proxyValue) +
    tlv("03", "0") +
    (expiry !== undefined ? tlv("04", expiry) : "");

  const body =
    tlv("00", "01") +
    tlv("01", "12") +
    tlv("26", account) +
    tlv("52", "0000") +
    tlv("53", "702") +
    tlv("54", amount.toFixed(2)) +
    tlv("58", "SG") +
    tlv("59", name) +
    tlv("60", "Singapore") +
    tlv("62", tlv("01", ref));

  return body + "6304" + crc16(body + "6304");
}

export function selectPayNowProxy(tenant: {
  paynow_uen: string | null;
  paynow_mobile: string | null;
}): { type: PayNowProxyType; value: string } | null {
  const uen = tenant.paynow_uen?.trim();
  if (uen) return { type: "uen", value: uen };
  const mobile = tenant.paynow_mobile?.trim();
  if (mobile) return { type: "mobile", value: mobile };
  return null;
}
