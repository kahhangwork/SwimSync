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
        const items = [];
        for (const c of sc.getAllComments()) {
          if (c.type === "Shebang") continue;
          const body = bodyOf(c);
          const marker = markerOf(body, lang);
          if (marker === "comment-ok") {
            const why = exceptionProblem(body);
            if (why) context.report({ loc: c.loc, messageId: "badException", data: { why } });
            continue;
          }
          if (marker && marker !== "shebang") continue;
          const box = containers.find((n) => n.range[0] <= c.range[0] && c.range[1] <= n.range[1]);
          const [s, e] = box ? box.range : c.range;
          const others = box && sc.getAllComments().some((o) => o !== c && box.range[0] <= o.range[0] && o.range[1] <= box.range[1] && markerOf(bodyOf(o), lang));
          const fixable = !(others || isFenced(c));
          items.push({ c, range: fixable ? removalRange(text, s, e) : null });
        }
        const fixes = items.map((it) => it.range && [...it.range]);
        for (let i = items.length - 1; i > 0; i--) {
          const a = fixes[i - 1], b = fixes[i];
          if (a && b && a[2] === "" && b[2] === "" && a[1] >= b[0]) {
            fixes[i - 1] = [a[0], Math.max(a[1], b[1]), ""];
            fixes[i] = false;
          }
        }
        items.forEach((it, i) => {
          const f = fixes[i];
          context.report({
            loc: it.c.loc,
            messageId: "prose",
            fix: f ? (fixer) => fixer.replaceTextRange([f[0], f[1]], f[2]) : null,
          });
        });
      },
    };
  },
};

export default { meta: { name: "eslint-plugin-swimsync" }, rules: { "no-comments": noComments } };
