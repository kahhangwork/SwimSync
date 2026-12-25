import { readFileSync } from "node:fs";
import { join } from "node:path";

const { expo } = JSON.parse(readFileSync(join(__dirname, "..", "app.json"), "utf8"));

describe("the app's identity in the stores", () => {
  it("both App IDs are com.swimchapter.app: a store never lets an uploaded App ID change", () => {
    expect([expo.ios.bundleIdentifier, expo.android.package]).toEqual(["com.swimchapter.app", "com.swimchapter.app"]);
  });

  it("the website keeps its own title: without web.name, the phone app's name replaces it on swimsync.sg", () => {
    expect(expo.web.name).toBe("SwimSync");
  });
});
