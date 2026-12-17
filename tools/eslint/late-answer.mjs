import { basename } from "node:path";
import { SourceCode } from "eslint";
import * as parser from "@typescript-eslint/parser";

const isFunction = (node) => /^(ArrowFunctionExpression|FunctionExpression|FunctionDeclaration)$/.test(node?.type);
const SETTER = /^set[A-Z]/;
const LOADER = /^(load|reload|refresh|fetch)([A-Z]|$)/;
const NOT_STATE = new Set(["setTimeout", "setInterval", "setImmediate"]);

function walk(node, keys, visit, parents = []) {
  if (!node || visit(node, parents) === false) return;
  for (const key of keys[node.type] ?? []) {
    for (const child of [node[key]].flat()) if (child) walk(child, keys, visit, [...parents, node]);
  }
}

const opened = new WeakMap();

function openFile(file, program) {
  if (!opened.has(program)) opened.set(program, new Map());
  const files = opened.get(program);
  if (files.has(file.fileName)) return files.get(file.fileName);
  const text = file.text;
  const parsed = parser.parseForESLint(text, { filePath: file.fileName, programs: [program], range: true, loc: true, comment: true, tokens: true, ecmaFeatures: { jsx: true }, sourceType: "module" });
  const source = new SourceCode({ text, ast: parsed.ast, parserServices: parsed.services, scopeManager: parsed.scopeManager, visitorKeys: parsed.visitorKeys });
  const functions = new Map();
  walk(parsed.ast, parsed.visitorKeys, (node, parents) => {
    node.parent = parents.at(-1) ?? null;
    if (isFunction(node)) functions.set(node.body.range[0], node);
  });
  files.set(file.fileName, { source, functions });
  return files.get(file.fileName);
}

export const noLateAnswer = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      late: "{{setter}} runs after a wait in a load that re-runs on [{{deps}}], so a slow old answer can replace a newer one. Skip it when the effect has moved on.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    const keys = sourceCode.visitorKeys;
    const { program } = sourceCode.parserServices;
    const checker = program.getTypeChecker();
    const sources = new Map([[sourceCode.ast, sourceCode]]);
    const sourceOf = (node) => {
      while (node.parent) node = node.parent;
      return sources.get(node);
    };
    const typeOf = (node) => checker.getTypeAtLocation(sourceOf(node).parserServices.esTreeNodeToTSNodeMap.get(node));
    const elsewhere = (node) => {
      const body = typeOf(node).getCallSignatures()[0]?.declaration?.body;
      const file = body?.getSourceFile();
      if (!file || file.isDeclarationFile || file.fileName.includes("/node_modules/") || file.fileName === sourceOf(node).parserServices.esTreeNodeToTSNodeMap.get(node).getSourceFile().fileName) return null;
      const { source, functions } = openFile(file, program);
      sources.set(source.ast, source);
      return functions.get(body.getStart()) ?? null;
    };
    const variable = (id) => {
      for (let scope = sourceOf(id).getScope(id); scope; scope = scope.upper) if (scope.set.has(id.name)) return scope.set.get(id.name);
      return null;
    };
    const initOf = (id) => variable(id)?.defs[0]?.node.init ?? null;
    const calls = (node, name) => node?.type === "CallExpression" && (node.callee.name ?? node.callee.property?.name) === name;
    const functionOf = (node) => {
      if (isFunction(node)) return node;
      if (calls(node, "useCallback")) return functionOf(node.arguments[0]);
      if (node?.type === "MemberExpression") return elsewhere(node);
      if (node?.type !== "Identifier") return null;
      const named = variable(node)?.defs[0];
      const def = named?.type === "Parameter" ? null : named?.node;
      const here = isFunction(def) ? def : def?.type === "VariableDeclarator" && def.id.type === "Identifier" ? functionOf(def.init) : null;
      return here ?? elsewhere(node);
    };
    const moves = (dep, seen = new Set()) => {
      if (dep?.type !== "Identifier") return Boolean(dep);
      const init = initOf(dep);
      if (calls(init, "useRef") || calls(init, "useRouter")) return false;
      if (calls(init, "useState")) return variable(dep).defs[0].node.id.elements?.[1]?.name !== dep.name;
      const memo = calls(init, "useCallback") ? init : elsewhere(dep)?.parent;
      if (!calls(memo, "useCallback")) return typeOf(dep).aliasSymbol?.name !== "Dispatch";
      if (seen.has(memo)) return false;
      return memo.arguments[1]?.type !== "ArrayExpression" || memo.arguments[1].elements.some((d) => moves(d, new Set([...seen, memo])));
    };

    const flagsOf = (effect) => {
      const flags = new Set();
      walk(effect.body, keys, (node, parents) => {
        if (node !== effect.body && isFunction(node) && parents.at(-1)?.type !== "ReturnStatement") return false;
        if (node.type !== "ReturnStatement" || !isFunction(node.argument)) return;
        walk(node.argument.body, keys, (inner) => {
          if (inner.type === "AssignmentExpression") {
            if (inner.left.type === "Identifier") flags.add(variable(inner.left));
            if (inner.left.type === "MemberExpression" && inner.left.object.type === "Identifier") flags.add(variable(inner.left.object));
          }
          if (calls(inner, "abort") && inner.callee.object?.type === "Identifier") flags.add(variable(inner.callee.object));
        });
      });
      return flags;
    };
    const asksIfStale = (test, flags, seen = new Set()) => {
      let found = false;
      walk(test, keys, (node) => {
        const asked = node.type === "CallExpression" ? functionOf(node.callee) : null;
        if (asked && !asked.async && !seen.has(asked)) found ||= asksIfStale(asked.body, flags, new Set([...seen, asked]));
        if (node.type === "Identifier" && flags.has(variable(node))) found = true;
        if (node.type === "BinaryExpression" && /^[!=]==?$/.test(node.operator)) {
          if ([node.left, node.right].some((side) => side.type === "MemberExpression" && side.property.name === "current")) found = true;
        }
      });
      return found;
    };
    const staleParams = (fn, args, flags) =>
      fn.params.flatMap((param, i) => {
        const id = param.type === "AssignmentPattern" ? param.left : param;
        const passes = isFunction(args[i]) ? asksIfStale(args[i].body, flags) : args[i]?.type === "Identifier" && flags.has(variable(args[i]));
        return passes && id.type === "Identifier" ? [sourceOf(fn).getDeclaredVariables(fn).find((v) => v.name === id.name)] : [];
      });
    const leaves = (node) => /^(Return|Throw)Statement$/.test((node.type === "BlockStatement" ? node.body.at(-1) : node)?.type);

    function lateSetters(fn, flags, isLate, seen, report) {
      if (!isFunction(fn) || seen.get(fn)?.has(isLate)) return;
      seen.set(fn, new Set([...(seen.get(fn) ?? []), isLate]));
      const waits = isLate ? [fn.range[0]] : [];
      const guards = [];
      const runsLate = (node, inside) => {
        const wait = Math.max(-1, ...waits.filter((w) => w < node.range[1]));
        return wait >= 0 && !inside && !guards.some((g) => g > wait && g <= node.range[1]);
      };
      const setters = [];
      const helpers = [];
      walk(fn.body, keys, (node, parents) => {
        if (isFunction(node)) return false;
        if (node.type === "AwaitExpression") waits.push(node.range[1]);
        if (node.type === "ForOfStatement" && node.await) waits.push(node.range[0]);
        if (node.type === "IfStatement" && leaves(node.consequent) && asksIfStale(node.test, flags)) guards.push(node.range[1]);
        if (node.type !== "CallExpression") return;
        const inside = parents.some((p, i) => {
          const child = parents[i + 1] ?? node;
          return (p.type === "IfStatement" || p.type === "ConditionalExpression" || p.type === "LogicalExpression") &&
            child !== (p.test ?? p.left) && asksIfStale(p.test ?? p.left, flags);
        });
        const name = node.callee.type === "Identifier" ? node.callee.name : null;
        if (name && SETTER.test(name) && !NOT_STATE.has(name) && !functionOf(node.callee)) setters.push({ node, name, inside });
        const helper = functionOf(node.callee);
        if (helper) helpers.push({ node, inside, helper });
        if (node.callee.type === "MemberExpression" && /^(then|catch|finally)$/.test(node.callee.property.name)) {
          for (const arg of node.arguments) {
            if (arg.type === "Identifier" && SETTER.test(arg.name) && !functionOf(arg)) report(arg, arg.name);
            else lateSetters(functionOf(arg), flags, true, seen, report);
          }
        }
      });
      for (const { node, name, inside } of setters) if (runsLate(node, inside)) report(node, name);
      for (const { node, inside, helper } of helpers) {
        lateSetters(helper, new Set([...flags, ...staleParams(helper, node.arguments, flags)]), runsLate(node, inside), seen, report);
      }
    }

    const loaders = [];
    const reported = new Set();
    const check = (at, fn, deps, asks = null) => {
      if (!fn || (deps && deps.type !== "ArrayExpression")) return;
      const moving = deps ? deps.elements.filter((d) => moves(d)) : [];
      if (deps && !moving.length) return;
      let first = null;
      const seen = new Map();
      lateSetters(fn, new Set([...flagsOf(fn), ...(asks ? [variable(asks)] : [])]), false, seen, (at, setter) => (first ??= sourceOf(at) === sourceCode ? `${setter}()` : `${setter}() in ${basename(sourceOf(at).parserServices.esTreeNodeToTSNodeMap.get(at).getSourceFile().fileName)}`));
      if (!first) return;
      for (const reached of seen.keys()) reported.add(reached);
      const names = deps ? moving.map((d) => sourceCode.getText(d)).join(", ") : "every call";
      context.report({ node: at, messageId: "late", data: { setter: first, deps: names } });
    };

    return {
      VariableDeclarator(node) {
        if (node.id.type === "Identifier" && LOADER.test(node.id.name) && calls(node.init, "useCallback")) loaders.push(node.init);
      },
      "Program:exit"() {
        for (const loader of loaders) {
          const fn = functionOf(loader);
          if (fn && !reported.has(fn)) check(loader.callee, fn, loader.arguments[1]);
        }
      },
      CallExpression(node) {
        if (calls(node, "useGuardedLoad")) {
          const load = functionOf(node.arguments[0]);
          const asks = load?.params[0];
          check(node.callee, load, null, asks?.type === "Identifier" ? asks : null);
          return;
        }
        let effect = null, deps = null;
        if (calls(node, "useEffect") || calls(node, "useLayoutEffect")) [effect, deps] = node.arguments;
        else if (calls(node, "useFocusEffect") && calls(node.arguments[0], "useCallback")) [effect, deps] = node.arguments[0].arguments;
        check(node.callee, functionOf(effect), deps);
      },
    };
  },
};
