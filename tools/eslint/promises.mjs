import ts from "typescript";
import { noLateAnswer } from "./late-answer.mjs";
import { oneLoadGuard } from "./load-guard.mjs";
import { noInlineExplanation, noNestedInfoTip } from "./info-tip.mjs";
import { noSubtitleLiteral } from "./subtitle-literal.mjs";

const WRITES = new Set(["insert", "update", "upsert", "delete", "upload", "remove", "invoke"]);
const READ_RPCS = new Set([
  "accounting_months", "accounting_summary", "app_now", "can_assign_role", "can_restore_admin", "class_coach_terms",
  "coach_is_active_class_shadow", "coach_is_main_on_session", "enrolment_start_bounds", "family_active_children",
  "find_roster_duplicates", "has_admin_area", "is_platform_admin", "list_student_claims", "markable_window_start",
  "my_admin_permissions", "my_class_prices", "my_lesson_coaches", "my_referrals", "package_backlog_page", "package_backlog_preview", "package_live_balances", "package_month_funding",
  "package_renewal_candidates", "package_usage", "platform_stranded_parents", "platform_tenant_admins",
  "platform_tenant_overview", "preview_package_price", "session_shadow_coaches", "session_tenant",
  "sessions_i_am_main_on", "student_package_coverage", "suggest_package_start", "tenant_unmarked_lesson_count",
  "unassigned_table", "unbilled_sealed_lessons",
  "coach_progress_due_count", "coach_progress_list", "my_new_progress", "progress_overdue", "progress_review_count", "repeated_misses", "missed_lesson_costs",
  "progress_review_queue", "progress_settings", "progress_update_history", "student_timeline",
  "my_privacy_step", "two_step_status",
  "family_lesson_estimates", "my_lesson_funding", "lesson_review_history", "holiday_review_year", "school_coverage_gaps",
  "lesson_billing_enabled", "lesson_family_reviews", "lesson_waiver_status", "holiday_recovery_cases",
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

const noBareFetch = {
  meta: {
    type: "problem",
    schema: [],
    messages: { bare: "fetch() throws when the connection drops, and the button that called it stays stuck. Call apiFetch() from lib/apiFetch.ts." },
  },
  create(context) {
    const owners = new Set(["window", "globalThis", "self"]);
    return {
      CallExpression(node) {
        const { callee } = node;
        const member = callee.type === "MemberExpression" && owners.has(callee.object.name) && callee.property.name === "fetch";
        if (member || callee.name === "fetch") context.report({ node, messageId: "bare" });
      },
    };
  },
};

export default { meta: { name: "eslint-plugin-swimsync-promises" }, rules: { "no-void-save": noVoidSave, "no-swallowed-save": noSwallowedSave, "await-untyped-step": awaitUntypedStep, "no-late-answer": noLateAnswer, "no-bare-fetch": noBareFetch, "one-load-guard": oneLoadGuard, "no-subtitle-literal": noSubtitleLiteral, "no-inline-explanation": noInlineExplanation, "no-nested-info-tip": noNestedInfoTip } };
