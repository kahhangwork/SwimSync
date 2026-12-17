import { mapsUrl } from "./maps";

it("searches Maps for the whole address, with # and & kept inside the query", () => {
  const url = new URL(mapsUrl(" 76 Holland Dr #01-02 & Pool, Singapore "));
  expect(url.origin + url.pathname).toBe("https://www.google.com/maps/search/");
  expect(url.searchParams.get("api")).toBe("1");
  expect(url.searchParams.get("query")).toBe("76 Holland Dr #01-02 & Pool, Singapore");
  expect(url.hash).toBe("");
});
