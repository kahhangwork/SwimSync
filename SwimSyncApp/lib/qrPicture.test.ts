import { crc32, inflateSync } from "node:zlib";
import QRCode from "qrcode";
import { buildPayNowPayload } from "./paynow";
import { qrPicture } from "./qrPicture";

const PAYLOADS = [
  ["a mobile number", { proxyType: "mobile", proxyValue: "91234567", amount: 88, merchantName: "App Money Swim", reference: "INV-2026-9931" }],
  ["a UEN and a long name", { proxyType: "uen", proxyValue: "202312345K", amount: 1234.56, merchantName: "The Very Long Swim School Name", reference: "PKG-2026-0001" }],
] as const;

function readPng(url: string) {
  expect(url.startsWith("data:image/png;base64,")).toBe(true);
  const png = Buffer.from(url.split(",")[1], "base64");
  expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const parts: Record<string, Buffer> = {};
  let at = 8;
  while (at < png.length) {
    const length = png.readUInt32BE(at);
    const name = png.toString("latin1", at + 4, at + 8);
    parts[name] = png.subarray(at + 8, at + 8 + length);
    expect(png.readUInt32BE(at + 8 + length)).toBe(crc32(png.subarray(at + 4, at + 8 + length)));
    at += 12 + length;
  }
  expect(Object.keys(parts)).toEqual(["IHDR", "IDAT", "IEND"]);
  const width = parts.IHDR.readUInt32BE(0);
  expect([width, parts.IHDR.readUInt32BE(4), ...parts.IHDR.subarray(8)]).toEqual([512, 512, 1, 0, 0, 0, 0]);
  const lines = inflateSync(parts.IDAT);
  const stride = width / 8 + 1;
  expect(lines.length).toBe(stride * width);
  const dark = (x: number, y: number) => ((lines[y * stride + 1 + (x >> 3)] >> (7 - (x & 7))) & 1) === 0;
  return { width, dark };
}

describe.each(PAYLOADS)("the phone's PayNow QR for %s", (_, bill) => {
  const text = buildPayNowPayload(bill);

  it("has the same square as the QR library's own, everywhere, inside a white edge", () => {
    const { width, dark } = readPng(qrPicture(text));
    const { size, data } = QRCode.create(text, { errorCorrectionLevel: "M" }).modules;
    const step = width / (size + 4);
    const seen: number[] = [];
    const wanted: number[] = [];
    for (let row = -2; row < size + 2; row++) {
      for (let col = -2; col < size + 2; col++) {
        const inside = row >= 0 && col >= 0 && row < size && col < size;
        wanted.push(inside && data[row * size + col] ? 1 : 0);
        seen.push(dark(Math.floor((col + 2.5) * step), Math.floor((row + 2.5) * step)) ? 1 : 0);
      }
    }
    expect(wanted.filter(Boolean).length).toBeGreaterThan(500);
    expect(seen).toEqual(wanted);
  });
});
