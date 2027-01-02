import assert from "node:assert/strict";
import { it } from "node:test";
import { Linter } from "eslint";
import config from "./lint.config.mjs";

const help = 'import { InfoTip as Hint } from "@/components/ui/InfoTip";';
const copy = "swimsync/no-inline-explanation";
const nesting = "swimsync/no-nested-info-tip";
const admin = "SwimChapterAdmin/components/Heading.tsx";
const app = "SwimChapterApp/features/family/ui/bits.tsx";

function check(filename, jsx, expected = [], imports = "") {
  const linter = new Linter({ cwd: process.cwd() });
  const rules = config.filter(c => c.rules?.[copy]);
  const plugins = config.find(c => c.plugins?.swimsync);
  const messages = linter.verify(imports + "export const node = " + jsx, [
    { files: ["**/*.tsx"], languageOptions: plugins.languageOptions, plugins: plugins.plugins },
    ...rules,
  ], { filename });
  assert.deepEqual(messages.map(m => m.ruleId), expected, jsx);
}

it("rejects known optional copy across both surfaces", () => {
  check(admin, "<p>The referrer&rsquo;s reward can expire. A friend’s first-package discount never expires. You can set a different discount for each product on Packages.</p>", [copy]);
  check(app, '<Text>Upcoming lessons {" "} and history for your children</Text>', [copy]);
  check(admin, '<span title="Put this class back on the schedule" />', [copy]);
  check(admin, "<p>All <strong>assigned</strong> classes</p>", [copy]);
  check(admin, '<p>All assigned classes <Hint about="classes" text="Details" /></p>', [copy], help);
});

it("leaves actions, links, warnings, live facts and ambiguous copy alone", () => {
  for (const jsx of ['<p role="alert">All assigned classes</p>', '<p><a href="/classes">All assigned classes</a></p>', '<Text>{count} classes</Text>', '<p>Press Send in WhatsApp</p>', '<p>New language for review.</p>', '<Hint text="All assigned classes" />']) check(admin, jsx);
  check("SwimChapterApp/components/Header.test.tsx", "<Text>All assigned classes</Text>");
});

it("requires a separate help control, including renamed imports", () => {
  for (const tag of ["button", "label", "a", "Pressable", "TouchableOpacity", "Text onPress={save}"]) {
    check(app, `<${tag}><View><Hint /></View></${tag.split(" ")[0]}>`, [nesting], help);
  }
  check(admin, "<><button>Save</button><Hint /></>", [], help);
  check(admin, "<button><InfoTip /></button>", [], 'import { InfoTip } from "./other";');
});
