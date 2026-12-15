import { relative } from "node:path";
import { ROOT, markerOf, exceptionProblem } from "../../scripts/lib/comments.mjs";
import { openFenceRanges } from "../../scripts/lib/fences.mjs";

const MESSAGE =
  "Prose comment. Delete it, or make the rule it states a check (COMMENT_PURGE_PLAN). " +
  "A sanctioned exception reads `// comment-ok: <reason> — until YYYY-MM-DD — approved <handle>`.";

function bodyOf(comment) {
  const lines = comment.type === "Block" ? comment.value.split("\n") : [comment.value];
  return lines.map((l) => l.replace(/^\s*\*?/, "").trim()).filter(Boolean).join(" ").trim();
}

function lineBounds(text, start, end) {
  const ls = text.lastIndexOf("\n", start - 1) + 1;
  let le = text.indexOf("\n", end);
  if (le < 0) le = text.length;
  return { ls, le };
}

function removalRange(text, start, end) {
  const { ls, le } = lineBounds(text, start, end);
  const before = text.slice(ls, start), after = text.slice(end, le);
  if (!before.trim() && !after.trim()) return [ls, Math.min(text.length, le + 1), ""];
  if (!after.trim()) {
    let s = start;
    while (s > ls && /[ \t]/.test(text[s - 1])) s--;
    return [s, end, ""];
  }
  const spaced = /\s/.test(text[start - 1] ?? " ") || /\s/.test(text[end] ?? " ");
  if (!before.trim()) {
    let e = end;
    while (e < le && /[ \t]/.test(text[e])) e++;
    return [start, e, ""];
  }
  return [start, end, spaced ? "" : " "];
}

const noComments = {
  meta: {
    type: "suggestion",
    fixable: "code",
    schema: [],
    messages: { prose: MESSAGE, badException: "Malformed comment-ok exception: {{why}}." },
  },
  create(context) {
    const sc = context.sourceCode;
    const text = sc.text;
    const lang = "js";
    const containers = [];
    const fenced = openFenceRanges(text, relative(ROOT, context.filename));
    const isFenced = (c) => fenced.some(([s, e]) => s === c.range[0] && e === c.range[1]);
    return {
      JSXExpressionContainer(node) {
        if (node.expression?.type === "JSXEmptyExpression") containers.push(node);
      },
      "Program:exit"() {
        for (const c of sc.getAllComments()) {
          if (c.type === "Shebang") continue;
          const body = bodyOf(c);
          const marker = markerOf(body, lang);
          if (marker === "comment-ok") {
            const why = exceptionProblem(body);
            if (why) context.report({ loc: c.loc, messageId: "badException", data: { why } });
            continue;
          }
          if (marker) continue;
          const box = containers.find((n) => n.range[0] <= c.range[0] && c.range[1] <= n.range[1]);
          const [s, e] = box ? box.range : c.range;
          const others = box && sc.getAllComments().some((o) => o !== c && box.range[0] <= o.range[0] && o.range[1] <= box.range[1] && markerOf(bodyOf(o), lang));
          context.report({
            loc: c.loc,
            messageId: "prose",
            fix: others || isFenced(c) ? null : (fixer) => {
              const [rs, re, repl] = removalRange(text, s, e);
              return fixer.replaceTextRange([rs, re], repl);
            },
          });
        }
      },
    };
  },
};

export default { meta: { name: "eslint-plugin-swimsync" }, rules: { "no-comments": noComments } };
