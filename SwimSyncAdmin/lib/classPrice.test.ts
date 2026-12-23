import { expect, it } from "vitest";
import { priceFrom } from "./classPrice";

it.each(["", "0", "0.00", "-5", "abc", "30.555", "1e3"])("%j is not a class price", (text) => {
  expect(priceFrom(text)).toBeNull();
});

it.each([["30", 30], [" 32.5 ", 32.5], ["0.05", 0.05]])("%j is S$%d", (text, price) => {
  expect(priceFrom(text)).toBe(price);
});
