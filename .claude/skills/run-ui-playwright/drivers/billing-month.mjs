import { waitForAny } from "./lib.mjs";

export const generateButton = (page) => page.getByRole("button", { name: /^Generate invoices for \w+ \d{4}$/ });

export async function pickBillingMonth(page, month) {
  await waitForAny(page.getByTestId("billing-months"));
  const earlier = page.getByRole("button", { name: "Bill an earlier month", exact: true });
  if ((await earlier.count()) > 0) await earlier.click();
  await page.getByLabel("Month to bill", { exact: true }).fill(month);
}

export async function billingMonthRow(page, month) {
  await waitForAny(page.getByTestId("billing-months"));
  const row = page.getByTestId(`billing-month-${month}`);
  const past = page.getByRole("button", { name: /^Past months/, expanded: false });
  if ((await row.count()) === 0 && (await past.count()) > 0) await past.click();
  await waitForAny(row);
  return row;
}
