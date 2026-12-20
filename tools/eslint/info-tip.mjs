import { readFileSync } from "node:fs";

const normal = s => s.replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
const phrases = new Set(readFileSync(new URL("./info-tip-copy.txt", import.meta.url), "utf8").trim().split("\n").map(normal));
const containers = new Set(["p", "div", "span", "small", "Text"]);
const emphasis = new Set(["em", "strong", "b", "i"]);
const actions = new Set(["button", "a", "label", "Pressable", "TouchableOpacity", "TouchableHighlight", "TouchableWithoutFeedback"]);

function literal(node) {
  if (node?.type === "JSXExpressionContainer") return literal(node.expression);
  if (node?.type === "TemplateLiteral" && !node.expressions.length) return node.quasis[0].value.cooked;
  return ["JSXText", "Literal"].includes(node?.type) && typeof node.value === "string" ? node.value : null;
}

function isHelp(context, node) {
  if (node.name.type !== "JSXIdentifier") return false;
  const scope = context.sourceCode.getScope(node);
  let binding;
  for (let s = scope; s && !binding; s = s.upper) binding = s.set.get(node.name.name);
  const def = binding?.defs[0];
  return def?.type === "ImportBinding" && def.node.imported?.name === "InfoTip" && /(^|\/)InfoTip$/.test(def.parent.source.value);
}

function content(context, node) {
  let text = "";
  for (const child of node.children) {
    if (child.type === "JSXElement" && isHelp(context, child.openingElement)) continue;
    const part = child.type === "JSXElement" && emphasis.has(child.openingElement.name.name) ? content(context, child) : literal(child);
    if (part == null) return null;
    text += part;
  }
  return text;
}

function protectedCopy(node) {
  for (let parent = node; parent; parent = parent.parent) {
    const tag = parent.openingElement;
    if (!tag) continue;
    if (["a", "label", "button", "InfoTip", "CellInfo"].includes(tag.name.name)) return true;
    if (tag.attributes.some(a => ["role", "accessibilityRole"].includes(a.name?.name) && ["alert", "status", "link", "button"].includes(literal(a.value)))) return true;
  }
  return false;
}

export const noInlineExplanation = {
  meta: { type: "problem", schema: [], messages: { copy: "This explanation already has a home in help. Use InfoTip or remove the repeated line (DESIGN.md)." } },
  create(context) {
    function check(node, text) {
      if (text && phrases.has(normal(text)) && !protectedCopy(node)) context.report({ node, messageId: "copy" });
    }
    return {
      JSXElement(node) {
        if (containers.has(node.openingElement.name.name)) check(node, content(context, node));
      },
      JSXAttribute(node) {
        if (node.name.name === "title") check(node, literal(node.value));
      },
    };
  },
};

export const noNestedInfoTip = {
  meta: { type: "problem", schema: [], messages: { nested: "Place InfoTip beside the action or label so opening help cannot activate it." } },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (!isHelp(context, node)) return;
        for (let p = node.parent.parent; p; p = p.parent) {
          const tag = p.openingElement;
          if (tag && (actions.has(tag.name.name) || tag.attributes.some(a => ["onClick", "onPress"].includes(a.name?.name)))) {
            context.report({ node, messageId: "nested" });
            return;
          }
        }
      },
    };
  },
};
