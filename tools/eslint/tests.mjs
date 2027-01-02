import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const FIXTURE_WRITES = new Set(["insert", "update", "upsert"]);
const PRESSES = new Set(["tap", "pressByText", "pressByTextMatch", "pressClassButton", "click", "press"]);
const WAITS = new Set([
  "settles", "untilText", "waitFor", "waitForAny", "waitForFunction", "waitForNone", "waitForResponse", "waitForSelector", "waitForURL",
]);
const LOADS = new Set(["goto", "gotoAuthed", "reload"]);
const SAVE_LABEL = /\b(save|confirm|yes)\b/i;
const LONG_SLEEP_MS = 2000;
const LOOK_BACK = 6;

const nameOf = (call) => (call.callee.type === "MemberExpression" ? call.callee.property.name : call.callee.name);

function* walk(node, keys) {
  yield node;
  for (const key of keys[node.type] ?? []) {
    for (const child of [node[key]].flat()) if (child) yield* walk(child, keys);
  }
}

const callsIn = (node, sc) => [...walk(node, sc.visitorKeys)].filter((n) => n.type === "CallExpression");

function marked(context, node, marker) {
  const re = new RegExp(`^\\s*${marker}:\\s*\\S`);
  return context.sourceCode.getAllComments().some((c) => c.loc.start.line === node.loc.end.line && re.test(c.value));
}

function variableOf(context, id) {
  for (let scope = context.sourceCode.getScope(id); scope; scope = scope.upper) {
    if (scope.set.has(id.name)) return scope.set.get(id.name);
  }
  return null;
}

function sameVariable(context, a, b) {
  const [one, two] = [variableOf(context, a), variableOf(context, b)];
  const isParam = (v) => v?.defs[0]?.type === "Parameter";
  return a.name === b.name && (one === two || isParam(one) || isParam(two));
}

function steps(node) {
  const names = [];
  let at = node;
  for (;;) {
    if (at.type === "CallExpression" && at.callee.type === "MemberExpression") {
      names.push(at.callee.property.name);
      at = at.callee.object;
    } else if (at.type === "MemberExpression") at = at.object;
    else if (at.type === "TSNonNullExpression") at = at.expression;
    else return { names, root: at };
  }
}

function siteTracker(context) {
  const sc = context.sourceCode;
  const visits = [];
  return {
    note(node) {
      const name = nameOf(node);
      const first = node.arguments[0];
      if (!first) return;
      if (["loginExpo", "gotoAuthed", "appLoginDies"].includes(name)) visits.push({ at: first, site: "app" });
      if (name === "loginAdmin") visits.push({ at: first, site: "admin" });
      if (name === "goto" && node.callee.type === "MemberExpression") {
        const url = sc.getText(first);
        const site = /\bEXPO\b/.test(url) ? "app" : /\bADMIN\b/.test(url) ? "admin" : null;
        if (site) visits.push({ at: node.callee.object, site });
      }
    },
    isApp(root, node) {
      const mine = visits.filter(({ at }) => {
        const owner = steps(at).root;
        return owner.type === "Identifier" && root?.type === "Identifier" && sameVariable(context, owner, root);
      });
      const last = mine.filter((v) => v.at.range[0] < node.range[0]).at(-1);
      return last ? last.site === "app" : mine.length > 0 && mine.every((v) => v.site === "app");
    },
  };
}

const isFunction = (node) => /Function(Expression|Declaration)$/.test(node?.type ?? "");

const fixtureWriteError = {
  meta: {
    type: "problem",
    schema: [],
    messages: { dropped: "Nothing reads the error of this .{{name}}(), so a refused write leaves the test asserting on a state it never set." },
  },
  create(context) {
    const discarded = (node) => {
      const up = node.parent;
      if (up.type === "ExpressionStatement") return node.type === "AwaitExpression";
      if (up.type === "VariableDeclarator" && up.id.type === "ObjectPattern") {
        return !up.id.properties.some((p) => p.type === "RestElement" || p.key.name === "error");
      }
      const inAll = up.type === "ArrayExpression" && up.parent.type === "CallExpression" && nameOf(up.parent) === "all";
      return up.type === "AwaitExpression" ? discarded(up) : inAll && discarded(up.parent);
    };
    return {
      CallExpression(node) {
        if (node.parent.type === "MemberExpression") return;
        const { names } = steps(node);
        const name = names.find((n) => FIXTURE_WRITES.has(n));
        if (name && names.includes("from") && !names.includes("throwOnError") && discarded(node)) {
          context.report({ node, messageId: "dropped", data: { name } });
        }
      },
    };
  },
};

function isAbsence(node) {
  if (node.type === "UnaryExpression" && node.operator === "!") return !(node.argument.type === "UnaryExpression" && node.argument.operator === "!");
  if (node.type === "LogicalExpression") {
    return node.operator === "||" ? isAbsence(node.left) || isAbsence(node.right) : isAbsence(node.left) && isAbsence(node.right);
  }
  if (node.type === "BinaryExpression") {
    const zero = [node.left, node.right].some((n) => n.type === "Literal" && n.value === 0);
    return zero && /^={2,3}$/.test(node.operator);
  }
  return false;
}

const noAbsenceWait = {
  meta: {
    type: "problem",
    schema: [],
    messages: { absence: "This waits only for something to be gone, which a page still loading also satisfies. Name what must be there instead, or use waitForNone(locator, { scope })." },
  },
  create(context) {
    const sc = context.sourceCode;
    const answers = (fn) => {
      if (fn.body.type !== "BlockStatement") return [fn.body];
      return fn.body.body.flatMap((s) => (s.type === "ReturnStatement" && s.argument ? [s.argument] : []));
    };
    return {
      CallExpression(node) {
        const name = nameOf(node);
        const done = name === "settles" ? node.arguments[1] : name === "waitForFunction" ? node.arguments[0] : null;
        if (!isFunction(done) || marked(context, node, "locator-ok")) return;
        if (/\blocation\b/.test(sc.getText(done))) return;
        if (answers(done).some(isAbsence)) context.report({ node, messageId: "absence" });
      },
    };
  },
};

const countOnTop = {
  meta: {
    type: "problem",
    schema: [],
    messages: { hidden: "The app keeps the screen you left mounted under aria-hidden, and this {{what}} still counts its copies. Wrap the locator in onTop(...), or find it with getByRole." },
  },
  create(context) {
    const sc = context.sourceCode;
    const sites = siteTracker(context);
    const seen = [];
    const origin = (node) => {
      const all = [];
      for (let at = node, hops = 0; hops < 8; hops++) {
        const { names, root } = steps(at);
        all.push(...names);
        const def = root.type === "Identifier" ? variableOf(context, root)?.defs[0]?.node : null;
        const init = def?.type === "VariableDeclarator" && def.id.type === "Identifier" ? def.init : null;
        if (!init || !/^(Call|Member)Expression$/.test(init.type)) return { names: all, root };
        at = init;
      }
      return { names: all, root: node };
    };
    return {
      CallExpression(node) {
        const name = nameOf(node);
        const first = node.arguments[0];
        sites.note(node);
        const filtersVisible = name === "filter" && first && /visible:\s*true/.test(sc.getText(first));
        if (node.callee.type === "MemberExpression" && (name === "count" || filtersVisible)) seen.push(node);
      },
      "Program:exit"() {
        for (const node of seen) {
          const { names, root } = origin(node.callee.object);
          const finder = names.find((n) => /^(getBy\w+|locator)$/.test(n));
          if (!finder || finder === "getByRole") continue;
          if (!sites.isApp(root, node) || marked(context, node, "locator-ok")) continue;
          context.report({ node, messageId: "hidden", data: { what: nameOf(node) === "count" ? ".count()" : "visible filter" } });
        }
      },
    };
  },
};

let placeholders = null;
function appPlaceholders() {
  if (placeholders) return placeholders;
  placeholders = new Set();
  const read = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!/^(node_modules|dist|web-build|__tests__|\..*)$/.test(entry.name)) read(path);
      } else if (/\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name)) {
        for (const [, value] of readFileSync(path, "utf8").matchAll(/placeholder\s*[=:]\s*(\{[^}]*\}|"[^"]*"|'[^']*'|`[^`]*`)/gi)) {
          for (const [, , text] of value.matchAll(/(["'`])(.*?)\1/g)) placeholders.add(text);
        }
      }
    }
  };
  for (const app of ["SwimChapterApp", "SwimChapterAdmin"]) read(join(ROOT, app));
  if (placeholders.size < 20) throw new Error(`found only ${placeholders.size} placeholder(s) in the two apps — the scan is broken`);
  return placeholders;
}

const placeholderInApp = {
  meta: {
    type: "problem",
    schema: [],
    messages: { unknown: 'Neither app has a field whose placeholder is exactly "{{text}}", so this matches nothing. Copy the app\'s text, or use getByPlaceholder().' },
  },
  create(context) {
    const look = (node, text) => {
      for (const [, , want] of (text ?? "").matchAll(/\[placeholder=(["'])(.*?)\1\]/g)) {
        if (!appPlaceholders().has(want)) context.report({ node, messageId: "unknown", data: { text: want } });
      }
    };
    return {
      Literal: (node) => typeof node.value === "string" && look(node, node.value),
      TemplateElement: (node) => look(node, node.value.cooked),
    };
  },
};

const statementsOf = (node) => (node.type === "SwitchCase" ? node.consequent : node.body);

function pageOf(call) {
  let at = call.callee.type === "Identifier" ? call.arguments[0] : call.callee.object;
  while (at) {
    const { root } = steps(at);
    if (root.type !== "CallExpression") return root;
    at = root.arguments[0];
  }
  return null;
}

const waitAfterSave = {
  meta: {
    type: "problem",
    schema: [],
    messages: { race: "The save pressed on line {{line}} may redirect by itself, and that redirect aborts this load. Wait for the app's own outcome first: settles, waitForURL or untilText." },
  },
  create(context) {
    const sc = context.sourceCode;
    const sites = siteTracker(context);
    const blocks = [];
    const samePage = (a, b) => a?.type === "Identifier" && b?.type === "Identifier" && sameVariable(context, a, b);
    const check = (block) => {
      const list = statementsOf(block);
      list.forEach((statement, i) => {
        if (statement.type !== "ExpressionStatement") return;
        const load = callsIn(statement, sc).find((c) => LOADS.has(nameOf(c)));
        if (!load) return;
        for (const before of list.slice(Math.max(0, i - LOOK_BACK), i).reverse()) {
          const calls = callsIn(before, sc);
          if (calls.some((c) => WAITS.has(nameOf(c)) || LOADS.has(nameOf(c)))) return;
          const save = calls.find((c) => PRESSES.has(nameOf(c)) && SAVE_LABEL.test(sc.getText(c)) && samePage(pageOf(c), pageOf(load)));
          if (save && sites.isApp(pageOf(save), save)) {
            context.report({ node: load, messageId: "race", data: { line: save.loc.start.line } });
            return;
          }
        }
      });
    };
    const collect = (block) => {
      blocks.push(block);
    };
    return { Program: collect, BlockStatement: collect, CallExpression: sites.note, "Program:exit": () => blocks.forEach(check) };
  },
};

const noSleepAfterLoad = {
  meta: {
    type: "problem",
    schema: [],
    messages: { sleep: "A fixed sleep after {{what}} turns a slow runner into a false product failure. Wait for what the page shows: untilText, settles, waitForAny or pollUntil." },
  },
  create(context) {
    const sc = context.sourceCode;
    const sleepOf = (statement) => {
      if (statement?.type !== "ExpressionStatement" || statement.expression.type !== "AwaitExpression") return 0;
      const call = statement.expression.argument;
      return call.type === "CallExpression" && nameOf(call) === "waitForTimeout" ? Number(call.arguments[0]?.value ?? 0) : 0;
    };
    const endsInPress = (call) => {
      if (call.callee.type !== "Identifier") return false;
      const def = variableOf(context, call.callee)?.defs[0]?.node;
      const fn = isFunction(def) ? def : def?.init;
      if (!isFunction(fn)) return false;
      const last = fn.body.type === "BlockStatement" ? fn.body.body.at(-1) : fn.body;
      return Boolean(last) && callsIn(last, sc).some((c) => PRESSES.has(nameOf(c)));
    };
    const check = (block) => {
      const list = statementsOf(block);
      list.forEach((statement, i) => {
        if (i === 0 || sleepOf(statement) < LONG_SLEEP_MS || marked(context, statement, "sleep-ok")) return;
        const before = list[i - 1];
        const value = before.type === "ExpressionStatement" ? before.expression : before.type === "VariableDeclaration" ? before.declarations.at(-1).init : null;
        if (value?.type !== "AwaitExpression" || value.argument.type !== "CallExpression") return;
        const call = value.argument;
        const what = LOADS.has(nameOf(call)) ? `${nameOf(call)}()` : endsInPress(call) ? `${nameOf(call)}(), which ends in a press,` : null;
        if (what) context.report({ node: statement, messageId: "sleep", data: { what } });
      });
    };
    return { Program: check, BlockStatement: check };
  },
};

export default {
  meta: { name: "eslint-plugin-swimsync-tests" },
  rules: {
    "fixture-write-error": fixtureWriteError,
    "no-absence-wait": noAbsenceWait,
    "count-on-top": countOnTop,
    "placeholder-in-app": placeholderInApp,
    "wait-after-save": waitAfterSave,
    "no-sleep-after-load": noSleepAfterLoad,
  },
};
