import ts from "typescript";

const WRITES = new Set(["insert", "update", "upsert", "delete", "upload", "remove", "invoke"]);
const READ_RPCS = new Set([
  "accounting_months", "accounting_summary", "app_now", "can_assign_role", "can_restore_admin", "class_coach_terms",
  "coach_is_active_class_shadow", "coach_is_main_on_session", "enrolment_start_bounds", "family_active_children",
  "find_roster_duplicates", "has_admin_area", "is_platform_admin", "list_student_claims", "markable_window_start",
  "my_admin_permissions", "my_referrals", "package_backlog_preview", "package_live_balances", "package_month_funding",
  "package_renewal_candidates", "package_usage", "platform_stranded_parents", "platform_tenant_admins",
  "platform_tenant_overview", "preview_package_price", "session_shadow_coaches", "session_tenant",
  "sessions_i_am_main_on", "student_package_coverage", "suggest_package_start", "tenant_unmarked_lesson_count",
  "unbilled_sealed_lessons",
]);
const PAGE_STEPS = new Set([
  "check", "clear", "click", "close", "dblclick", "dispatchEvent", "evaluate", "fill", "focus", "goBack", "goto", "hover",
  "press", "pressSequentially", "reload", "screenshot", "scrollIntoViewIfNeeded", "selectOption", "setInputFiles", "type",
  "uncheck", "waitFor", "waitForEvent", "waitForFunction", "waitForLoadState", "waitForSelector", "waitForTimeout", "waitForURL",
]);
const RUNS_IN_PAGE = new Set(["addInitScript", "evaluate", "evaluateAll", "evaluateHandle", "settles", "waitForFunction"]);

const memberName = (call) => (ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : null);
const calleeName = (call) => memberName(call) ?? (ts.isIdentifier(call.expression) ? call.expression.text : null);

function savesByFetch(call) {
  const options = call.arguments[1];
  if (!options) return false;
  if (!ts.isObjectLiteralExpression(options)) return true;
  const method = options.properties.find((p) => p.name?.getText() === "method");
  return Boolean(method && !(ts.isPropertyAssignment(method) && /^["'`]GET["'`]$/.test(method.initializer.getText())));
}

function whySave(call, checker, seen) {
  const name = calleeName(call);
  if (name === "fetch") return savesByFetch(call) ? "it sends a fetch that is not a GET" : null;
  const target = checker.getResolvedSignature(call)?.declaration;
  const file = target?.getSourceFile().fileName ?? "";
  if (file.includes("/@supabase/")) {
    if (name === "rpc") {
      const rpc = call.arguments[0];
      return rpc && ts.isStringLiteralLike(rpc) && READ_RPCS.has(rpc.text) ? null : `it calls rpc(${rpc?.getText() ?? ""})`;
    }
    return WRITES.has(name) ? `it calls .${name}()` : null;
  }
  if (file.includes("/node_modules/")) return null;
  if (!target?.body) return file ? `the body of ${name ?? "this call"}() cannot be seen from here` : null;
  return whySaveIn(target.body, checker, seen);
}

function whySaveIn(body, checker, seen) {
  if (seen.has(body)) return null;
  seen.add(body);
  let why = null;
  const visit = (node) => {
    if (why) return;
    if (ts.isCallExpression(node)) {
      const found = whySave(node, checker, seen);
      if (found && !found.startsWith("the body of")) why = found;
    }
    ts.forEachChild(node, visit);
  };
  visit(body);
  return why;
}

function whySaves(node, checker) {
  const direct = ts.isCallExpression(node) ? whySave(node, checker, new Set()) : null;
  return direct ?? whySaveIn(node, checker, new Set());
}

const noVoidSave = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      save: "`void` hides a save that may fail: {{why}}. Await it and read its error.",
      unsent: "A Supabase query runs only when it is awaited, so `void` never sends it.",
    },
  },
  create(context) {
    const services = context.sourceCode.parserServices;
    const checker = services.program.getTypeChecker();
    return {
      'UnaryExpression[operator="void"]'(node) {
        const inner = services.esTreeNodeToTSNodeMap.get(node.argument);
        const type = checker.getTypeAtLocation(inner);
        if (type.getProperty("then") && !type.getProperty("finally")) {
          context.report({ node, messageId: "unsent" });
          return;
        }
        const why = whySaves(inner, checker);
        if (why) context.report({ node, messageId: "save", data: { why } });
      },
    };
  },
};

function ignoresError(handler) {
  if (!handler || !/^(ArrowFunction|Function)Expression$/.test(handler.type)) return false;
  const { body } = handler;
  if (body.type === "BlockStatement") {
    return body.body.every((s) => s.type === "ReturnStatement" && (!s.argument || isConstant(s.argument)));
  }
  return isConstant(body);
}

function isConstant(node) {
  if (node.type === "Literal") return true;
  if (node.type === "Identifier") return node.name === "undefined";
  if (node.type === "UnaryExpression") return isConstant(node.argument);
  if (node.type === "ObjectExpression") return node.properties.length === 0;
  return node.type === "ArrayExpression" && node.elements.length === 0;
}

const noSwallowedSave = {
  meta: {
    type: "problem",
    schema: [],
    messages: { swallowed: "This drops the failure of a save: {{why}}. Show the error, or return it to the caller." },
  },
  create(context) {
    const services = context.sourceCode.parserServices;
    const checker = services.program.getTypeChecker();
    const reportIfSave = (node, work) => {
      const why = whySaves(services.esTreeNodeToTSNodeMap.get(work), checker);
      if (why) context.report({ node, messageId: "swallowed", data: { why } });
    };
    return {
      CallExpression(node) {
        if (node.callee.type !== "MemberExpression") return;
        const handler = { catch: node.arguments[0], then: node.arguments[1] }[node.callee.property.name];
        if (ignoresError(handler)) reportIfSave(node.callee.property, node.callee.object);
      },
      TryStatement(node) {
        if (node.handler && node.handler.body.body.length === 0) reportIfSave(node.handler, node.block);
      },
    };
  },
};

function chainNames(node) {
  const names = [];
  for (let at = node; at; at = at.type === "CallExpression" ? at.callee : at.type === "MemberExpression" ? at.object : null) {
    if (at.type === "MemberExpression" && at.property.type === "Identifier") names.push(at.property.name);
  }
  return names;
}

const awaitUntypedStep = {
  meta: {
    type: "problem",
    schema: [],
    messages: { step: "Nothing awaits this .{{name}}(), so the next line runs before it finishes and its error is lost. Await it." },
  },
  create(context) {
    const services = context.sourceCode.parserServices;
    const checker = services.program.getTypeChecker();
    const inPage = (node) =>
      context.sourceCode.getAncestors(node).some((a) => a.type === "CallExpression" && RUNS_IN_PAGE.has(a.callee.property?.name ?? a.callee.name));
    return {
      ExpressionStatement(node) {
        let call = node.expression;
        if (call.type === "UnaryExpression" && call.operator === "void") call = call.argument;
        if (call.type !== "CallExpression" || call.callee.type !== "MemberExpression") return;
        const [last, ...before] = chainNames(call);
        if (last === "then" || last === "catch") return;
        const query = last === "rpc" || before.includes("from") || before.includes("rpc");
        if (!query && !PAGE_STEPS.has(last)) return;
        const type = checker.getTypeAtLocation(services.esTreeNodeToTSNodeMap.get(call));
        if (!(type.flags & ts.TypeFlags.Any) || inPage(node)) return;
        context.report({ node, messageId: "step", data: { name: last } });
      },
    };
  },
};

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

const noLateAnswer = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      late: "{{setter}}() runs after a wait in a load that re-runs on [{{deps}}], so a slow old answer can replace a newer one. Skip it when the effect has moved on.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    const keys = sourceCode.visitorKeys;
    const variable = (id) => {
      for (let scope = sourceCode.getScope(id); scope; scope = scope.upper) if (scope.set.has(id.name)) return scope.set.get(id.name);
      return null;
    };
    const initOf = (id) => variable(id)?.defs[0]?.node.init ?? null;
    const calls = (node, name) => node?.type === "CallExpression" && (node.callee.name ?? node.callee.property?.name) === name;
    const functionOf = (node) => {
      if (isFunction(node)) return node;
      if (calls(node, "useCallback")) return functionOf(node.arguments[0]);
      if (node?.type !== "Identifier") return null;
      const named = variable(node)?.defs[0];
      const def = named?.type === "Parameter" ? null : named?.node;
      return isFunction(def) ? def : def?.type === "VariableDeclarator" && def.id.type === "Identifier" ? functionOf(def.init) : null;
    };
    const moves = (dep, seen = new Set()) => {
      if (dep?.type !== "Identifier") return Boolean(dep);
      const init = initOf(dep);
      if (seen.has(init)) return false;
      if (calls(init, "useRef") || calls(init, "useRouter")) return false;
      if (calls(init, "useState")) return variable(dep).defs[0].node.id.elements?.[1]?.name !== dep.name;
      if (!calls(init, "useCallback")) return true;
      return init.arguments[1]?.type !== "ArrayExpression" || init.arguments[1].elements.some((d) => moves(d, new Set([...seen, init])));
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
        return passes && id.type === "Identifier" ? [sourceCode.getDeclaredVariables(fn).find((v) => v.name === id.name)] : [];
      });
    const leaves = (node) => /^(Return|Throw)Statement$/.test((node.type === "BlockStatement" ? node.body.at(-1) : node)?.type);

    function lateSetters(fn, flags, isLate, seen, report) {
      if (!isFunction(fn) || seen.has(`${fn.range[0]}:${isLate}`)) return;
      seen.add(`${fn.range[0]}:${isLate}`);
      const waits = isLate ? [fn.range[0]] : [];
      const guards = [];
      const runsLate = (node, inside) => {
        const wait = Math.max(-1, ...waits.filter((w) => w <= node.range[1]));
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
    const check = (at, fn, deps) => {
      if (!fn || (deps && deps.type !== "ArrayExpression")) return;
      const moving = deps ? deps.elements.filter((d) => moves(d)) : [];
      if (deps && !moving.length) return;
      let first = null;
      const seen = new Set();
      lateSetters(fn, flagsOf(fn), false, seen, (_at, setter) => (first ??= setter));
      if (!first) return;
      for (const key of seen) reported.add(Number(key.split(":")[0]));
      const names = deps ? moving.map((d) => sourceCode.getText(d)).join(", ") : "every render";
      context.report({ node: at, messageId: "late", data: { setter: first, deps: names } });
    };

    return {
      VariableDeclarator(node) {
        if (node.id.type === "Identifier" && LOADER.test(node.id.name) && calls(node.init, "useCallback")) loaders.push(node.init);
      },
      "Program:exit"() {
        for (const loader of loaders) {
          const fn = functionOf(loader);
          if (fn && !reported.has(fn.range[0])) check(loader.callee, fn, loader.arguments[1]);
        }
      },
      CallExpression(node) {
        let effect = null, deps = null;
        if (calls(node, "useEffect") || calls(node, "useLayoutEffect")) [effect, deps] = node.arguments;
        else if (calls(node, "useFocusEffect") && calls(node.arguments[0], "useCallback")) [effect, deps] = node.arguments[0].arguments;
        check(node.callee, functionOf(effect), deps);
      },
    };
  },
};

export default { meta: { name: "eslint-plugin-swimsync-promises" }, rules: { "no-void-save": noVoidSave, "no-swallowed-save": noSwallowedSave, "await-untyped-step": awaitUntypedStep, "no-late-answer": noLateAnswer } };
