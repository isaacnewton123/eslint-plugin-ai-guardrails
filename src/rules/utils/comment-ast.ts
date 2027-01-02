import { TSESTree } from '@typescript-eslint/utils';

type AstChild =
  | TSESTree.Node
  | TSESTree.Node[]
  | string
  | number
  | boolean
  | null
  | undefined;

export interface StatementTokenState {
  tokens: Set<string>;
  stack: TSESTree.Node[];
}

export type VisitorKeysMap = Record<string, readonly string[] | undefined>;

const isAstNode = (value: AstChild): value is TSESTree.Node =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  'type' in value;

export const extractWords = (input: string): string[] =>
  input
    .toLowerCase()
    .replace(/[^a-z0-9_]+/gu, ' ')
    .split(/\s+/u)
    .filter(Boolean);

const pushChildNodes = (
  current: TSESTree.Node,
  stack: TSESTree.Node[],
  visitorKeys: VisitorKeysMap | undefined
): void => {
  const record = current as unknown as Record<string, AstChild>;
  const keys = visitorKeys?.[current.type];

  if (keys) {
    for (const key of keys) {
      const value = record[key];
      if (Array.isArray(value)) {
        for (const item of value) {
          if (isAstNode(item)) stack.push(item);
        }
      } else if (isAstNode(value)) {
        stack.push(value);
      }
    }
    return;
  }

  for (const key of Object.keys(record)) {
    if (key === 'parent') continue;
    const value = record[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (isAstNode(item)) stack.push(item);
      }
    } else if (isAstNode(value)) {
      stack.push(value);
    }
  }
};

export const isIncrementLikeStatement = (statement: TSESTree.Statement): boolean => {
  if (statement.type !== 'ExpressionStatement') return false;
  const expression = statement.expression;
  return (
    expression.type === 'UpdateExpression' ||
    (expression.type === 'AssignmentExpression' &&
      expression.operator === '+=' &&
      expression.right.type === 'Literal' &&
      expression.right.value === 1)
  );
};

export const isFunctionNode = (node: TSESTree.Node | null | undefined): boolean => {
  if (!node) return false;
  if (
    node.type === 'FunctionDeclaration' ||
    node.type === 'FunctionExpression' ||
    node.type === 'ArrowFunctionExpression'
  ) {
    return true;
  }
  if (node.type === 'VariableDeclaration') {
    return node.declarations.some((d) => d.init && isFunctionNode(d.init));
  }
  if (node.type === 'ExportNamedDeclaration') {
    return isFunctionNode(node.declaration);
  }
  if (node.type === 'ExportDefaultDeclaration') {
    return isFunctionNode(node.declaration);
  }
  return false;
};

export const hasTokenOverlap = (
  statement: TSESTree.Node,
  commentWords: Set<string>,
  statementTokenCache: Map<TSESTree.Node, StatementTokenState>,
  visitorKeys: VisitorKeysMap | undefined
): boolean => {
  let state = statementTokenCache.get(statement);
  if (!state) {
    state = { tokens: new Set<string>(), stack: [statement] };
    statementTokenCache.set(statement, state);
  }

  for (const word of commentWords) {
    if (state.tokens.has(word)) {
      return true;
    }
  }

  while (state.stack.length > 0) {
    const current = state.stack.pop();
    if (!current) continue;

    let matched = false;

    if (current.type === 'Identifier') {
      const lower = current.name.toLowerCase();
      state.tokens.add(lower);
      if (commentWords.has(lower)) {
        matched = true;
      }
    } else if (current.type === 'Literal' && typeof current.value === 'string') {
      for (const word of extractWords(current.value)) {
        state.tokens.add(word);
        if (commentWords.has(word)) {
          matched = true;
        }
      }
    }

    pushChildNodes(current, state.stack, visitorKeys);

    if (matched) {
      return true;
    }
  }

  return false;
};
