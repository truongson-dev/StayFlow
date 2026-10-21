/**
 * Form actions are never locked because the input is invalid (D1–D5): a press reveals the problems inline and focuses
 * the first one. This rule reports a `disabled` / `canSubmit` / `canSend` JSX value built from validity checks
 * (`safeParse`, `.success`, `.trim()`, `*FieldErrors(...)`, `*Problems(...)`, or a name such as `valid`, `ready`,
 * `complete`, `canSubmit`, `<x>Valid`) on an action element (a button, `Form.Submit`, a panel taking `canSubmit`).
 * A local `const` is followed to its initializer, so a check moved into a variable is still found. Busy, loading,
 * unchanged (`dirty`, or one input compared with another), permission and count-limit locks stay allowed; name a
 * load state for what it is (`loaded`), not `ready`. A lock on a plain state value (`!picked`) cannot be told from a load flag by syntax; "nothing chosen"
 * is still a validity problem that a press explains on the picker (packages/ui README, Q3).
 * Chat composers keep Send locked while empty through `MessageComposer` / `MobileChatComposer` `empty`; a composer
 * built from plain controls names that same lock `empty`, which is not followed further.
 */
const LOCK_PROPS = new Set(['disabled', 'canSubmit', 'canSend']);
/** `disabled` matters on actions only; a checkbox or a select locked by workflow state is not a submit. */
const ACTION_ELEMENT = /(?:^button$|Button$|Submit$|Close$|Action$)/;

function elementName(name) {
  if (name.type === 'JSXIdentifier') return name.name;
  if (name.type === 'JSXMemberExpression') return name.property.name;
  return '';
}
const VALIDITY_NAME = /^(?:is)?(?:valid|ready|complete|canSubmit)$|^(?:is)?[a-z]\w*Valid$/;
const VALIDITY_CALL = /(?:FieldErrors|Problems)$/;
const VALIDITY_MEMBER = new Set(['success', 'canSubmit']);
const VALIDITY_METHOD = new Set(['safeParse', 'trim']);

/**
 * The `const` initializer an identifier stands for, so a lock built in a local (`const ok = schema.safeParse(x)
 * .success`) is checked like one written inline; undefined for a parameter, state or other binding.
 */
function constInitializer(node, scope) {
  for (let current = scope; current; current = current.upper) {
    const variable = current.set.get(node.name);
    if (!variable) continue;
    const definition = variable.defs.length === 1 ? variable.defs[0] : undefined;
    if (definition?.type !== 'Variable' || definition.parent.kind !== 'const') return undefined;
    return definition.node.id.type === 'Identifier' ? definition.node.init : undefined;
  }
  return undefined;
}

const EQUALITY = new Set(['===', '!==', '==', '!=']);
const isLiteral = (node) => node.type === 'Literal' || node.type === 'TemplateLiteral';

/**
 * The first validity check inside `node`, as a short description for the message; undefined when there is none.
 * `identity` is set inside an equality of two non-literal values (`draft !== applied`): that compares one input with
 * another (an unchanged or same-request lock), so a `trim()` normalizing either side is not an emptiness check there.
 */
function validityCheck(node, scope, seen = new Set(), identity = false) {
  if (!node || typeof node !== 'object') return undefined;
  const check = (child) => validityCheck(child, scope, seen, identity);
  switch (node.type) {
    case 'Identifier': {
      if (VALIDITY_NAME.test(node.name)) return node.name;
      // `empty` is the one sanctioned "nothing to send" lock of a message composer (owner Q2).
      if (node.name === 'empty' || !scope || seen.has(node.name)) return undefined;
      seen.add(node.name);
      const found = check(constInitializer(node, scope));
      return found && `${node.name} = …${found}`;
    }
    case 'MemberExpression': {
      const property = !node.computed && node.property.type === 'Identifier' ? node.property.name : undefined;
      if (property && VALIDITY_MEMBER.has(property)) return `.${property}`;
      if (property && VALIDITY_NAME.test(property)) return `.${property}`;
      return check(node.object);
    }
    case 'CallExpression': {
      const callee = node.callee.type === 'ChainExpression' ? node.callee.expression : node.callee;
      if (callee.type === 'MemberExpression' && callee.property.type === 'Identifier') {
        if (VALIDITY_METHOD.has(callee.property.name) && !(identity && callee.property.name === 'trim'))
          return `${callee.property.name}()`;
        if (VALIDITY_CALL.test(callee.property.name)) return `${callee.property.name}()`;
      }
      if (callee.type === 'Identifier' && VALIDITY_CALL.test(callee.name)) return `${callee.name}()`;
      return check(callee) ?? node.arguments.map(check).find(Boolean);
    }
    case 'ChainExpression':
    case 'UnaryExpression':
    case 'TSNonNullExpression':
    case 'TSAsExpression':
      return check(node.expression ?? node.argument);
    case 'BinaryExpression':
      if (EQUALITY.has(node.operator) && !isLiteral(node.left) && !isLiteral(node.right)) {
        const compare = (side) => validityCheck(side, scope, seen, true);
        return compare(node.left) ?? compare(node.right);
      }
      return check(node.left) ?? check(node.right);
    case 'LogicalExpression':
      return check(node.left) ?? check(node.right);
    case 'ConditionalExpression':
      return check(node.test) ?? check(node.consequent) ?? check(node.alternate);
    default:
      return undefined;
  }
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'Form actions are never disabled for invalid input; show the problems on press instead.' },
    schema: [],
    messages: {
      validity:
        '`{{prop}}` is built from `{{check}}`: never lock a form action for invalid input. Use `useForm` + `Form.Submit` (or `form.submit`) so a press shows the problems inline; keep `disabled` for busy, loading, unchanged or `blocked` permission locks only.',
      composer:
        '`canSend` is built from `{{check}}`: pass `empty` to the composer for "nothing to send" and keep other locks in `disabled`.',
    },
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name.type !== 'JSXIdentifier' || !LOCK_PROPS.has(node.name.name)) return;
        if (node.name.name === 'disabled' && !ACTION_ELEMENT.test(elementName(node.parent.name))) return;
        const value = node.value?.type === 'JSXExpressionContainer' ? node.value.expression : undefined;
        const check = validityCheck(value, context.sourceCode.getScope(node));
        if (!check) return;
        context.report({
          node,
          messageId: node.name.name === 'canSend' ? 'composer' : 'validity',
          data: { prop: node.name.name, check },
        });
      },
    };
  },
};
