
export const DMY: Intl.DateTimeFormatOptions = {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
};

export const ROW_LIMIT = 1000;

export const money = (n: number) => `S$${Number(n).toFixed(2)}`;
