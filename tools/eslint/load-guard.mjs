const STALE = /stale|cancel|abort/i;

const isCurrent = (node) => node?.type === "MemberExpression" && node.property.name === "current";
const answersConstant = (fn) => /^(ArrowFunction|Function)Expression$/.test(fn.type) && fn.body.type === "Literal" && typeof fn.body.value === "boolean";

export const oneLoadGuard = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      counter: "This counts loads by hand, and each copy has to be right on its own. Use useGuardedLoad() from components/useGuardedLoad.ts.",
      optional: "A default for {{name}} lets a bare reload() skip the check. Make it required, and let useGuardedLoad() pass it.",
    },
  },
  create(context) {
    return {
      UpdateExpression(node) {
        if (isCurrent(node.argument)) context.report({ node, messageId: "counter" });
      },
      AssignmentExpression(node) {
        if (/^[+-]=$/.test(node.operator) && isCurrent(node.left)) context.report({ node, messageId: "counter" });
      },
      AssignmentPattern(node) {
        if (node.left.type === "Identifier" && STALE.test(node.left.name) && answersConstant(node.right)) {
          context.report({ node, messageId: "optional", data: { name: node.left.name } });
        }
      },
    };
  },
};
