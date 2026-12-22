const cents = new Intl.NumberFormat("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const money = (amount: number) => `S$${cents.format(amount)}`;
