import { TSESTree } from '@typescript-eslint/utils';

type AstChild = TSESTree.Node | TSESTree.Node[] | string | number | boolean | null | undefined;

/** Cached identifier tokens and remaining DFS stack for one AST statement. */
export interface StatementTokenState {
  tokens: Set<string>;
  stack: TSESTree.Node[];
}

/** Mapping from ESTree node kinds to traversable child property names. */
export type VisitorKeysMap = Record<string, readonly string[] | undefined>;

const isAstNode = (value: AstChild): value is TSESTree.Node =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && 'type' in value;

/** Normalizes arbitrary text into lowercase alphanumeric word tokens. */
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

/** Detects simple update or plus-one assignment expressions on statements. */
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

/** Determines whether an AST node declares or exports a callable body. */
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

/** Determines whether an AST node supports docstring-length comments. */
export const isDocstringTargetNode = (node: TSESTree.Node | null | undefined): boolean => {
  if (!node) return false;
  if (
    isFunctionNode(node) ||
    node.type === 'ClassDeclaration' ||
    node.type === 'ClassExpression' ||
    node.type === 'MethodDefinition' ||
    node.type === 'TSInterfaceDeclaration' ||
    node.type === 'TSTypeAliasDeclaration' ||
    node.type === 'TSEnumDeclaration'
  ) {
    return true;
  }
  if (node.type === 'VariableDeclaration') {
    return node.declarations.some((d) => d.init && isDocstringTargetNode(d.init));
  }
  if (node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration') {
    return isDocstringTargetNode(node.declaration);
  }
  return false;
};

const unwrapClassDeclaration = (
  node: TSESTree.Node | null | undefined
): TSESTree.ClassDeclaration | null => {
  if (!node) return null;
  if (node.type === 'ClassDeclaration') return node;
  if (
    (node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration') &&
    node.declaration?.type === 'ClassDeclaration'
  ) {
    return node.declaration;
  }
  return null;
};

/** Checks whether a comment block directly precedes a member method. */
export const isPrecedingClassMethod = (
  prevStatement: TSESTree.ProgramStatement | undefined,
  blockEndLine: number,
  lines: readonly string[]
): boolean => {
  const classDecl = unwrapClassDeclaration(prevStatement);
  if (!classDecl) return false;

  for (const member of classDecl.body.body) {
    if (member.type !== 'MethodDefinition' || !member.loc) continue;
    const memberLine = member.loc.start.line;
    if (memberLine <= blockEndLine) continue;

    let onlyBlank = true;
    for (let line = blockEndLine + 1; line < memberLine; line++) {
      if (lines[line - 1]?.trim() !== '') {
        onlyBlank = false;
        break;
      }
    }
    if (onlyBlank) return true;
  }

  return false;
};

/** Counts overlapping comment words in a statement up to requiredCount. */
export const countTokenOverlap = (
  statement: TSESTree.Node,
  commentWords: Set<string>,
  statementTokenCache: Map<TSESTree.Node, StatementTokenState>,
  visitorKeys: VisitorKeysMap | undefined,
  requiredCount: number
): number => {
  let state = statementTokenCache.get(statement);
  if (!state) {
    state = { tokens: new Set<string>(), stack: [statement] };
    statementTokenCache.set(statement, state);
  }

  const matchedWords = new Set<string>();
  for (const word of commentWords) {
    if (state.tokens.has(word)) {
      matchedWords.add(word);
      if (matchedWords.size >= requiredCount) {
        return matchedWords.size;
      }
    }
  }

  while (state.stack.length > 0) {
    const current = state.stack.pop();
    if (!current) continue;

    if (current.type === 'Identifier') {
      const lower = current.name.toLowerCase();
      state.tokens.add(lower);
      if (commentWords.has(lower)) {
        matchedWords.add(lower);
      }
    } else if (current.type === 'Literal' && typeof current.value === 'string') {
      for (const word of extractWords(current.value)) {
        state.tokens.add(word);
        if (commentWords.has(word)) {
          matchedWords.add(word);
        }
      }
    }

    pushChildNodes(current, state.stack, visitorKeys);

    if (matchedWords.size >= requiredCount) {
      return matchedWords.size;
    }
  }

  return matchedWords.size;
};

/** Lazily walks an AST statement to detect overlap with comment words. */
export const hasTokenOverlap = (
  statement: TSESTree.Node,
  commentWords: Set<string>,
  statementTokenCache: Map<TSESTree.Node, StatementTokenState>,
  visitorKeys: VisitorKeysMap | undefined
): boolean => countTokenOverlap(statement, commentWords, statementTokenCache, visitorKeys, 1) >= 1;

/** Checks whether a short comment shares a high token ratio with code. */
export const hasHighOverlapRatio = (
  statement: TSESTree.Node,
  commentWords: Set<string>,
  statementTokenCache: Map<TSESTree.Node, StatementTokenState>,
  visitorKeys: VisitorKeysMap | undefined
): boolean => {
  if (commentWords.size > 6) return false;
  const requiredOverlap =
    commentWords.size === 1 ? 1 : Math.max(2, Math.ceil(commentWords.size * 0.6));
  return (
    countTokenOverlap(statement, commentWords, statementTokenCache, visitorKeys, requiredOverlap) >=
    requiredOverlap
  );
};
