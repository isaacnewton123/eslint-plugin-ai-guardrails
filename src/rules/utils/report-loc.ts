import type { TSESLint, TSESTree } from '@typescript-eslint/utils';

/** Builds a source location spanning the first line of a file. */
export const getFirstLineLoc = (lines: readonly string[]): TSESTree.SourceLocation => ({
  start: { line: 1, column: 0 },
  end: { line: 1, column: lines[0]?.length ?? 0 }
});

/** Computes a compact header span for a reported callable declaration. */
export const getFunctionHeaderLoc = (
  node:
    TSESTree.FunctionDeclaration | TSESTree.FunctionExpression | TSESTree.ArrowFunctionExpression,
  sourceCode: TSESLint.SourceCode
): TSESTree.SourceLocation => {
  const start = node.loc.start;
  const openBrace =
    node.body.type === 'BlockStatement' ? sourceCode.getFirstToken(node.body) : null;

  if (
    openBrace?.loc &&
    (openBrace.loc.end.line > start.line ||
      (openBrace.loc.end.line === start.line && openBrace.loc.end.column >= start.column))
  ) {
    return { start, end: openBrace.loc.end };
  }

  const lineLength = sourceCode.lines[start.line - 1]?.length ?? start.column;
  return {
    start,
    end: { line: start.line, column: Math.max(lineLength, start.column) }
  };
};
