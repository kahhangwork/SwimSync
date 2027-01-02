import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { coverage } from "./coverage.mjs";

const checkpoint = JSON.parse(readFileSync("SwimChapterDocs/reviewed-release.json", "utf8"));
const history = execFileSync(process.execPath, ["scripts/release.mjs", "history"], {
  encoding: "utf8",
  maxBuffer: 16 * 1024 * 1024,
});
console.log(JSON.stringify(coverage(checkpoint, JSON.parse(history)), null, 2));
