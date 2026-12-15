
export type ParsedHoliday = { date: string; name: string };
export type CsvParseResult = { holidays: ParsedHoliday[]; errors: string[] };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(field);
      field = "";
    } else {
      field += ch;
    }
  }
  out.push(field);
  return out.map((f) => f.trim());
}

export function parseHolidaysCsv(text: string): CsvParseResult {
  const holidays: ParsedHoliday[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();

  const lines = text
    .split(/\r\n|\r|\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return { holidays, errors: ["The file is empty."] };
  }

  let dateCol = 0;
  let nameCol = -1;
  let startRow = 0;
  const header = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const looksLikeHeader =
    header.includes("date") && header.some((h) => h.includes("holiday"));
  if (looksLikeHeader) {
    dateCol = header.indexOf("date");
    nameCol = header.findIndex((h) => h.includes("holiday"));
    startRow = 1;
  }

  for (let i = startRow; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const date = (cols[dateCol] ?? "").trim();
    const name = (nameCol >= 0 ? cols[nameCol] : cols[cols.length - 1] ?? "").trim();

    if (!isRealDate(date)) {
      errors.push(`Row ${i + 1}: "${date}" is not a valid YYYY-MM-DD date.`);
      continue;
    }
    if (!name) {
      errors.push(`Row ${i + 1}: missing a holiday name.`);
      continue;
    }
    if (seen.has(date)) continue;
    seen.add(date);
    holidays.push({ date, name });
  }

  return { holidays, errors };
}
