import type { TSESLint } from '@typescript-eslint/utils';

/** Callback returning effective lines within an inclusive 1-based range. */
export type EffectiveLineCounter = (startLine?: number, endLine?: number) => number;

const getSourceLines = (sourceCode: TSESLint.SourceCode): readonly string[] =>
  sourceCode.lines ?? sourceCode.getText().split(/\r?\n/u);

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
    for (let index = 0; index < totalLines; index += 1) {
      if (lines[index].trim() === '') {
        ignoredFlags[index + 1] = 1;
      }
    }
  }

  if (skipComments) {
    for (const comment of sourceCode.getAllComments()) {
      if (!comment.loc) {
        continue;
      }
      const commentStart = Math.max(1, comment.loc.start.line);
      const commentEnd = Math.min(totalLines, comment.loc.end.line);
      for (let line = commentStart; line <= commentEnd; line += 1) {
        ignoredFlags[line] = 1;
      }
    }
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
