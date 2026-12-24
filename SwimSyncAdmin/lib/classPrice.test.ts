import { expect, it } from "vitest";
import { PRICE_HINT, priceFrom, priceProblem } from "./classPrice";

it.each(["", "0", "0.00", "-5", "abc", "30.555", "1e3"])("%j is not a class price", (text) => {
  expect(priceFrom(text)).toBeNull();
});

it.each([["30", 30], [" 32.5 ", 32.5], ["0.05", 0.05]])("%j is S$%d", (text, price) => {
  expect(priceFrom(text)).toBe(price);
});

it.each([["", null], ["  ", null], ["30", null], ["30.5", null], ["30.555", PRICE_HINT], ["0", PRICE_HINT], ["$30", PRICE_HINT]])(
  "typing %j says %j", (text, says) => {
    expect(priceProblem(text)).toBe(says);
  });
