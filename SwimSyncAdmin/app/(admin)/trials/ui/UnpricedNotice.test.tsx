import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import type { TrialsState } from "../domain/useTrials";
import { UnpricedNotice } from "./UnpricedNotice";

const show = (names: string[]) =>
  render(<UnpricedNotice t={{ unpriced: names.map((name) => ({ id: name, name, rate: null })) } as unknown as TrialsState} />);

it("names each class type with no trial price and links to where it is set", () => {
  show(["Group", "Squad"]);
  expect(screen.getByText("Set a price for these class types: Group, Squad")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Set trial prices" }).getAttribute("href")).toBe("/settings/class-types");
});

it("shows nothing once every class type has a price", () => {
  expect(show([]).container.textContent).toBe("");
});
