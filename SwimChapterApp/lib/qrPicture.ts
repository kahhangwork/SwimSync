import QRCode from "qrcode";

const WIDTH = 512;
const MARGIN = 2;
const PNG_START = [137, 80, 78, 71, 13, 10, 26, 10];

const four = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

function crc32(bytes: number[]): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32(bytes: number[]): number {
  let a = 1;
  let b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return b * 65536 + a;
}

function chunk(name: string, data: number[]): number[] {
  const body = [...name].map((c) => c.charCodeAt(0)).concat(data);
  return [...four(data.length), ...body, ...four(crc32(body))];
}

function unpacked(bytes: number[]): number[] {
  const n = bytes.length;
  if (n > 0xffff) throw new Error(`qrPicture: ${n} bytes do not fit one block`);
  return [0x78, 0x01, 0x01, n & 255, n >>> 8, ~n & 255, (~n >>> 8) & 255, ...bytes, ...four(adler32(bytes))];
}

export function qrPicture(text: string): string {
  const { size, data } = QRCode.create(text).modules;
  const scale = WIDTH / (size + MARGIN * 2);
  const isDark = (x: number, y: number) => {
    const col = Math.floor(x / scale) - MARGIN;
    const row = Math.floor(y / scale) - MARGIN;
    return col >= 0 && row >= 0 && col < size && row < size && Boolean(data[row * size + col]);
  };

  const lines: number[] = [];
  for (let y = 0; y < WIDTH; y++) {
    lines.push(0);
    for (let x = 0; x < WIDTH; x += 8) {
      let byte = 0;
      for (let bit = 0; bit < 8; bit++) byte = (byte << 1) | (isDark(x + bit, y) ? 0 : 1);
      lines.push(byte);
    }
  }

  const png = [
    ...PNG_START,
    ...chunk("IHDR", [...four(WIDTH), ...four(WIDTH), 1, 0, 0, 0, 0]),
    ...chunk("IDAT", unpacked(lines)),
    ...chunk("IEND", []),
  ];
  let binary = "";
  for (const byte of png) binary += String.fromCharCode(byte);
  return `data:image/png;base64,${btoa(binary)}`;
}
