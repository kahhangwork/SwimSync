import { describe, it, expect } from "vitest";
import { toCsv, type CsvColumn } from "./csv";

type Row = { name: string; amount: number | null };
const cols: CsvColumn<Row>[] = [
  { header: "Name", value: (r) => r.name },
  { header: "Amount", value: (r) => r.amount },
];

describe("toCsv — quoting", () => {
  it("quotes fields containing commas, quotes, or newlines and doubles inner quotes", () => {
    const csv = toCsv(
      [{ name: 'Tan, Jr "TJ"', amount: 30 }, { name: "line1\nline2", amount: null }],
      cols,
    );
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe("Name,Amount");
    expect(lines[1]).toBe('"Tan, Jr ""TJ""",30');
    expect(csv).toContain('"line1\nline2",');
    expect(csv.endsWith(',')).toBe(true);
  });

  it("leaves a plain field unquoted", () => {
    expect(toCsv([{ name: "Ethan", amount: 30 }], cols)).toBe("Name,Amount\r\nEthan,30");
  });
});

describe("toCsv — formula-injection guard (⚠ RISK 3)", () => {
  it.each(["=1+1", "+1", "-1", "@x", "\tx", "\rx"])(
    "prefixes a field starting with %j with a single quote",
    (bad) => {
      const csv = toCsv([{ name: bad, amount: 1 }], cols);
      const field = csv.split("\r\n")[1].split(",")[0];
      expect(field.replace(/^"/, "").startsWith("'")).toBe(true);
    },
  );

  it("neutralises =1+1 to '=1+1 exactly", () => {
    expect(toCsv([{ name: "=1+1", amount: 1 }], cols)).toBe("Name,Amount\r\n'=1+1,1");
  });

  it("does NOT guard a numeric negative — a number cannot be a formula, and Excel must keep it numeric", () => {
    expect(toCsv([{ name: "Ethan", amount: -5 }], cols)).toBe("Name,Amount\r\nEthan,-5");
    const stringy: CsvColumn<{ v: string }>[] = [{ header: "V", value: (r) => r.v }];
    expect(toCsv([{ v: "-1+1" }], stringy)).toBe("V\r\n'-1+1");
  });
});
