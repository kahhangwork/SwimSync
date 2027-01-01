import { assertEquals } from "jsr:@std/assert@1";
import { appUrlFrom } from "./appUrl.ts";

Deno.test("a missing, empty or retired address becomes the new one", () => {
  for (const old of [undefined, "", " ", "https://swimsync.sg", "https://www.swimsync.sg/"])
    assertEquals(appUrlFrom(old), "https://app.swimchapter.com");
});

Deno.test("another address is kept, without a closing slash", () => {
  assertEquals(appUrlFrom("http://localhost:8081/"), "http://localhost:8081");
});
