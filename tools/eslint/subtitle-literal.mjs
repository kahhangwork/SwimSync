const TITLED = new Set(["PageHeader", "MetricCard", "Drawer"]);

const isPlainText = (node) =>
  (node?.type === "Literal" && typeof node.value === "string") || (node?.type === "TemplateLiteral" && node.expressions.length === 0);

export const noSubtitleLiteral = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      literal: "This {{name}} subtitle is the same sentence every time. Show a live fact (a count, an amount, a date, a name) or leave it out (DESIGN.md, the No Subtitle Rule).",
    },
  },
  create(context) {
    return {
      JSXAttribute(node) {
        const name = node.parent.name.name;
        if (node.name.name !== "subtitle" || !TITLED.has(name)) return;
        const value = node.value?.type === "JSXExpressionContainer" ? node.value.expression : node.value;
        if (isPlainText(value)) context.report({ node, messageId: "literal", data: { name } });
      },
    };
  },
};
