import { buildPayNowPayload, crc16, selectPayNowProxy } from "./paynow";


describe("crc16", () => {
  it("matches the canonical CRC-16/CCITT-FALSE check vector", () => {
    expect(crc16("123456789")).toBe("29B1");
  });
});

describe("buildPayNowPayload", () => {
  it("reproduces the VirgilZhao/paynow published example byte-for-byte", () => {
    expect(
      buildPayNowPayload({
        proxyType: "uen",
        proxyValue: "12345678",
        amount: 0.99,
        merchantName: "testcompany",
        reference: "testordernumber12345678",
        expiry: "20260304",
      }),
    ).toBe(
      "00020101021226470009SG.PAYNOW01012020812345678030100408202603045204" +
        "0000530370254040.995802SG5911testcompany6009Singapore6227012" +
        "3testordernumber1234567863040047",
    );
  });

  it("encodes a mobile proxy as +65 with type 0, amount locked", () => {
    const p = buildPayNowPayload({
      proxyType: "mobile",
      proxyValue: "91234567",
      amount: 300,
      merchantName: "Swim School",
      reference: "INV-2026-0001",
    });
    expect(p).toContain("0009SG.PAYNOW");
    expect(p).toContain("01010");
    expect(p).toContain("0211+6591234567");
    expect(p).toContain("03010");
    expect(p).toContain("5406300.00");
    expect(p).toContain("62170113INV-2026-0001");
    expect(p.slice(-4)).toBe(crc16(p.slice(0, -4)));
  });

  it("formats amounts to exactly two decimals", () => {
    const p = buildPayNowPayload({
      proxyType: "mobile",
      proxyValue: "91234567",
      amount: 25.5,
      merchantName: "X",
      reference: "R",
    });
    expect(p).toContain("540525.50");
  });

  it.each([0, -5, NaN, Infinity])("refuses amount %p", (amount) => {
    expect(() =>
      buildPayNowPayload({
        proxyType: "mobile",
        proxyValue: "91234567",
        amount,
        merchantName: "X",
        reference: "R",
      }),
    ).toThrow(/refusing amount/);
  });

  it.each(["1234567", "912345678", "9123456a", "+6591234567"])(
    "refuses malformed mobile proxy %p (stored form is 8 bare digits)",
    (proxyValue) => {
      expect(() =>
        buildPayNowPayload({
          proxyType: "mobile",
          proxyValue,
          amount: 10,
          merchantName: "X",
          reference: "R",
        }),
      ).toThrow(/8 digits/);
    },
  );

  it("refuses a blank UEN, a blank name, and an over-long reference", () => {
    const base = {
      proxyType: "uen" as const,
      proxyValue: "201403121W",
      amount: 10,
      merchantName: "X",
      reference: "R",
    };
    expect(() =>
      buildPayNowPayload({ ...base, proxyValue: "  " }),
    ).toThrow(/blank UEN/);
    expect(() =>
      buildPayNowPayload({ ...base, merchantName: "  " }),
    ).toThrow(/blank merchant name/);
    expect(() =>
      buildPayNowPayload({ ...base, reference: "X".repeat(26) }),
    ).toThrow(/1-25 chars/);
  });
});

describe("a school name a bank can read", () => {
  const nameIn = (merchantName: string) => {
    const p = buildPayNowPayload({ proxyType: "uen", proxyValue: "202312345K", amount: 160, merchantName, reference: "INV-2026-0142" });
    expect(Buffer.from(p, "utf8").length).toBe(p.length);
    const at = p.indexOf("5802SG59") + 8;
    return p.slice(at + 2, at + 2 + Number(p.slice(at, at + 2)));
  };

  it.each([
    ["Swim School & Co.", "Swim School & Co."],
    ["Café Swim", "Cafe Swim"],
    ["Tan\u2019s Swim", "Tan's Swim"],
    ["游泳 Swim", "Swim"],
    ["游泳学校", "NA"],
  ])("%s goes in as %s: the lengths and checksum count one byte a letter", (name, sent) => {
    expect(nameIn(name)).toBe(sent);
  });
});

describe("selectPayNowProxy", () => {
  it("prefers UEN over mobile — corporate statements carry the reference", () => {
    expect(
      selectPayNowProxy({ paynow_uen: "201403121W", paynow_mobile: "91234567" }),
    ).toEqual({ type: "uen", value: "201403121W" });
  });

  it("falls back to mobile, treats blanks as absent, and returns null when unconfigured", () => {
    expect(
      selectPayNowProxy({ paynow_uen: "  ", paynow_mobile: "91234567" }),
    ).toEqual({ type: "mobile", value: "91234567" });
    expect(selectPayNowProxy({ paynow_uen: null, paynow_mobile: null })).toBeNull();
    expect(selectPayNowProxy({ paynow_uen: "", paynow_mobile: "  " })).toBeNull();
  });
});

describe("the PayNow amount is machine-readable", () => {
  it("encodes a four-figure amount bare, with no thousands separator", () => {
    const p = buildPayNowPayload({
      proxyType: "mobile",
      proxyValue: "91234567",
      amount: 1260,
      merchantName: "X",
      reference: "R",
    });
    expect(p).toContain("54071260.00");
    expect(p).not.toContain("1,260");
  });
});
