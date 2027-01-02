import type { TSESLint, TSESTree } from '@typescript-eslint/utils';

/** Callback returning effective lines within an inclusive 1-based range. */
export type EffectiveLineCounter = (startLine?: number, endLine?: number) => number;

const getSourceLines = (sourceCode: TSESLint.SourceCode): readonly string[] =>
  sourceCode.lines ?? sourceCode.getText().split(/\r?\n/u);

const markBlankLines = (lines: readonly string[], ignoredFlags: Uint8Array): void => {
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].trim() === '') {
      ignoredFlags[index + 1] = 1;
    }
  }
};

const markCommentOnlyLinesFromTokens = (
  tokens: readonly TSESTree.Token[],
  comments: readonly TSESTree.Comment[],
  totalLines: number,
  ignoredFlags: Uint8Array
): void => {
  const codeLineFlags = new Uint8Array(totalLines + 1);
  for (const token of tokens) {
    if (!token.loc) {
      continue;
    }
    const tokenStart = Math.max(1, token.loc.start.line);
    const tokenEnd = Math.min(totalLines, token.loc.end.line);
    for (let line = tokenStart; line <= tokenEnd; line += 1) {
      codeLineFlags[line] = 1;
    }
  }

  for (const comment of comments) {
    if (!comment.loc) {
      continue;
    }
    const commentStart = Math.max(1, comment.loc.start.line);
    const commentEnd = Math.min(totalLines, comment.loc.end.line);
    for (let line = commentStart; line <= commentEnd; line += 1) {
      if (codeLineFlags[line] === 0) {
        ignoredFlags[line] = 1;
      }
    }
  }
};

const isLineOnlyCommentSpans = (
  lineText: string,
  spans: Array<[startCol: number, endCol: number]>
): boolean => {
  spans.sort((a, b) => a[0] - b[0]);
  let cursor = 0;
  for (const [startCol, endCol] of spans) {
    if (startCol > cursor && lineText.slice(cursor, startCol).trim() !== '') {
      return false;
    }
    if (endCol > cursor) {
      cursor = endCol;
    }
  }
  return lineText.slice(cursor).trim() === '';
};

const markCommentOnlyLinesFromSpans = (
  lines: readonly string[],
  comments: readonly TSESTree.Comment[],
  totalLines: number,
  ignoredFlags: Uint8Array
): void => {
  const spansByLine = new Map<number, Array<[number, number]>>();
  const addSpan = (line: number, startCol: number, endCol: number): void => {
    const existing = spansByLine.get(line);
    if (existing) {
      existing.push([startCol, endCol]);
    } else {
      spansByLine.set(line, [[startCol, endCol]]);
    }
  };

  for (const comment of comments) {
    if (!comment.loc) {
      continue;
    }
    const startLine = Math.max(1, comment.loc.start.line);
    const endLine = Math.min(totalLines, comment.loc.end.line);
    for (let line = startLine + 1; line < endLine; line += 1) {
      ignoredFlags[line] = 1;
    }
    if (startLine === endLine) {
      addSpan(startLine, comment.loc.start.column, comment.loc.end.column);
    } else {
      addSpan(startLine, comment.loc.start.column, lines[startLine - 1].length);
      addSpan(endLine, 0, comment.loc.end.column);
    }
  }

  for (const [line, spans] of spansByLine) {
    if (ignoredFlags[line] === 0 && isLineOnlyCommentSpans(lines[line - 1], spans)) {
      ignoredFlags[line] = 1;
    }
  }
};

const markCommentOnlyLines = (
  sourceCode: TSESLint.SourceCode,
  lines: readonly string[],
  totalLines: number,
  ignoredFlags: Uint8Array
): void => {
  const comments = sourceCode.getAllComments();
  if (comments.length === 0) {
    return;
  }
  const tokens = sourceCode.ast?.tokens;
  if (Array.isArray(tokens)) {
    markCommentOnlyLinesFromTokens(tokens, comments, totalLines, ignoredFlags);
  } else {
    markCommentOnlyLinesFromSpans(lines, comments, totalLines, ignoredFlags);
  }
};

/** Builds a prefix-sum table for O(1) effective-line range queries. */
export const createEffectiveLineCounter = (
  sourceCode: TSESLint.SourceCode,
  skipBlankLines: boolean,
  skipComments: boolean
): EffectiveLineCounter => {
  const lines = getSourceLines(sourceCode);
  const totalLines = lines.length;

  if (totalLines === 0) {
    return () => 0;
  }

  if (!skipBlankLines && !skipComments) {
    return (startLine = 1, endLine = totalLines): number => {
      const clampedStart = Math.max(1, startLine);
      const clampedEnd = Math.min(totalLines, endLine);
      return clampedEnd < clampedStart ? 0 : clampedEnd - clampedStart + 1;
    };
  }

  // 1-indexed flags (index 0 unused) align directly with ESTree line numbers.
  const ignoredFlags = new Uint8Array(totalLines + 1);

  if (skipBlankLines) {
    markBlankLines(lines, ignoredFlags);
  }

  if (skipComments) {
    markCommentOnlyLines(sourceCode, lines, totalLines, ignoredFlags);
  }

  // 1-indexed prefix sums enable O(1) range sums via end minus (start - 1).
  const ignoredPrefix = new Int32Array(totalLines + 1);
  for (let line = 1; line <= totalLines; line += 1) {
    ignoredPrefix[line] = ignoredPrefix[line - 1] + ignoredFlags[line];
  }

  return (startLine = 1, endLine = totalLines): number => {
    // Clamp out-of-bounds lines so prefix lookups stay inside typed arrays.
    const clampedStart = Math.max(1, startLine);
    const clampedEnd = Math.min(totalLines, endLine);
    if (clampedEnd < clampedStart) {
      return 0;
    }
    const rawLines = clampedEnd - clampedStart + 1;
    const ignoredCount = ignoredPrefix[clampedEnd] - ignoredPrefix[clampedStart - 1];
    return rawLines - ignoredCount;
  };
};

/** Computes effective line totals for an entire file or bounded line span. */
export const countEffectiveLines = (
  sourceCode: TSESLint.SourceCode,
  skipBlankLines: boolean,
  skipComments: boolean,
  startLine?: number,
  endLine?: number
): number =>
  createEffectiveLineCounter(sourceCode, skipBlankLines, skipComments)(startLine, endLine);
