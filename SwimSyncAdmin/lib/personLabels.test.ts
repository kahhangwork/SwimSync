import { expect, it } from "vitest";
import { coachLabels, personLabels } from "./personLabels";

const person = (id: string, name: string, email?: string | null) => ({ id, name, email });
const labels = (...people: ReturnType<typeof person>[]) => [...personLabels(people).values()];

it("adds an email only to a name two people share, whatever its case or spacing", () => {
  expect(labels(person("a", "Mei Lin", "mei@x.test"), person("b", "mei  lin ", "lin@x.test"), person("c", "Ann", "ann@x.test")))
    .toEqual(["Mei Lin · mei@x.test", "mei  lin · lin@x.test", "Ann"]);
});

it.each([null, undefined, " "])("falls back to the ID when a namesake's email is %j", (email) => {
  expect(labels(person("a", "Mei Lin", "mei@x.test"), person("b", "Mei Lin", email))).toEqual(["Mei Lin · mei@x.test", "Mei Lin · b"]);
});

it("does not treat one person listed twice as two people", () => {
  expect(labels(person("a", "Mei Lin", "mei@x.test"), person("a", "Mei Lin", "mei@x.test"))).toEqual(["Mei Lin"]);
});

it("labels coaches from their full name", () => {
  expect([...coachLabels([{ id: "k1", full_name: "Ben", email: "b1@x.test" }, { id: "k2", full_name: "Ben", email: "b2@x.test" }])])
    .toEqual([["k1", "Ben · b1@x.test"], ["k2", "Ben · b2@x.test"]]);
});
