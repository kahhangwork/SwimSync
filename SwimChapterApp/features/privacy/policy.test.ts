import { POLICY } from "./policy";

const text = POLICY.map((block) => block.text).join("\n");

it("is the real policy: every section is there, with who runs the app and where to write", () => {
  expect(POLICY.filter((block) => block.kind === "heading").map((block) => block.text)).toEqual([
    "What we hold and why",
    "Who can see it",
    "How long we keep it",
    "Deleting your account",
    "Seeing or changing what we hold",
    "Security and changes",
  ]);
  expect(text).toContain("SwimChapter is run by Ngo Kah Hang in Singapore");
  expect(text).toContain("data protection officer at swimchapterapp@gmail.com.");
});

it("shows no draft wording or formatting marks", () => {
  expect(text).not.toMatch(/draft|not final|not published|\*\*|\[|\]|^#/im);
});
