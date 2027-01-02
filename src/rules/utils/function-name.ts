import { TSESTree } from '@typescript-eslint/utils';

type FunctionNode =
  TSESTree.FunctionDeclaration | TSESTree.FunctionExpression | TSESTree.ArrowFunctionExpression;

type TypeWrapperNode =
  | TSESTree.TSAsExpression
  | TSESTree.TSSatisfiesExpression
  | TSESTree.TSTypeAssertion
  | TSESTree.TSNonNullExpression
  | TSESTree.TSInstantiationExpression
  | TSESTree.ChainExpression;

const isTypeWrapper = (node: TSESTree.Node): node is TypeWrapperNode =>
  node.type === 'TSAsExpression' ||
  node.type === 'TSSatisfiesExpression' ||
  node.type === 'TSTypeAssertion' ||
  node.type === 'TSNonNullExpression' ||
  node.type === 'TSInstantiationExpression' ||
  node.type === 'ChainExpression';

const getPropertyKeyName = (key: TSESTree.PropertyName): string | null => {
  if (key.type === 'Identifier') {
    return key.name;
  }
  if (key.type === 'PrivateIdentifier') {
    return `#${key.name}`;
  }
  if (key.type === 'Literal') {
    return String(key.value);
  }
  return null;
};

const getDirectBindingName = (parent: TSESTree.Node): string | null => {
  if (parent.type === 'ExportDefaultDeclaration') {
    return 'default';
  }
  if (parent.type === 'VariableDeclarator' && parent.id.type === 'Identifier') {
    return parent.id.name;
  }
  if (parent.type === 'AssignmentExpression' && parent.left.type === 'Identifier') {
    return parent.left.name;
  }
  if (
    parent.type === 'Property' ||
    parent.type === 'MethodDefinition' ||
    parent.type === 'PropertyDefinition'
  ) {
    return getPropertyKeyName(parent.key);
  }
  return null;
};

const getCalleeName = (callee: TSESTree.Node): string | null => {
  if (callee.type === 'Identifier') {
    return callee.name;
  }
  if (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.property.type === 'Identifier'
  ) {
    const objectName = getCalleeName(callee.object);
    return objectName ? `${objectName}.${callee.property.name}` : null;
  }
  if (callee.type === 'CallExpression') {
    return getCalleeName(callee.callee);
  }
  if (callee.type === 'TaggedTemplateExpression') {
    return getCalleeName(callee.tag);
  }
  if (isTypeWrapper(callee)) {
    return getCalleeName(callee.expression);
  }
  return null;
};

const getStaticStringArg = (arg: TSESTree.CallExpressionArgument | undefined): string | null => {
  if (!arg) {
    return null;
  }
  if (arg.type === 'Literal' && typeof arg.value === 'string') {
    return arg.value;
  }
  if (arg.type === 'TemplateLiteral' && arg.expressions.length === 0 && arg.quasis.length === 1) {
    return arg.quasis[0].value.cooked ?? arg.quasis[0].value.raw;
  }
  return null;
};

const formatCallLabel = (callExpr: TSESTree.CallExpression): string | null => {
  const calleeName = getCalleeName(callExpr.callee);
  if (!calleeName) {
    return null;
  }
  const label = getStaticStringArg(callExpr.arguments[0]);
  return label !== null ? `${calleeName}('${label}')` : calleeName;
};

const unwrapTypeParents = (node: TSESTree.Node): TSESTree.Node => {
  let current: TSESTree.Node = node;
  while (current.parent && isTypeWrapper(current.parent)) {
    current = current.parent;
  }
  return current;
};

/** Resolves a readable name for declarations, bindings, and wrappers. */
export const getFunctionName = (node: FunctionNode): string => {
  if ((node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression') && node.id) {
    return node.id.name;
  }

  let current: TSESTree.Node = node;
  let nearestCall: TSESTree.CallExpression | null = null;

  while (current.parent) {
    const parent: TSESTree.Node = current.parent;
    const directName = getDirectBindingName(parent);
    if (directName) {
      return directName;
    }

    if (isTypeWrapper(parent)) {
      current = parent;
      continue;
    }

    if (parent.type === 'CallExpression' && parent.arguments.includes(current as never)) {
      nearestCall ??= parent;
      current = parent;
      continue;
    }

    break;
  }

  if (nearestCall) {
    return formatCallLabel(nearestCall) ?? '<anonymous>';
  }

  return '<anonymous>';
};

/** Checks if a callback is passed to an ignored callee or its variants. */
export const isIgnoredCallback = (
  node: FunctionNode,
  ignoredCallees: ReadonlySet<string>
): boolean => {
  if (ignoredCallees.size === 0 || node.type === 'FunctionDeclaration') {
    return false;
  }

  const argNode = unwrapTypeParents(node);
  const parent = argNode.parent;
  if (!parent || parent.type !== 'CallExpression' || !parent.arguments.includes(argNode as never)) {
    return false;
  }

  const calleeName = getCalleeName(parent.callee);
  if (!calleeName) {
    return false;
  }

  if (ignoredCallees.has(calleeName)) {
    return true;
  }

  let dotIndex = calleeName.indexOf('.');
  while (dotIndex !== -1) {
    if (ignoredCallees.has(calleeName.slice(0, dotIndex))) {
      return true;
    }
    dotIndex = calleeName.indexOf('.', dotIndex + 1);
  }

  return false;
};
