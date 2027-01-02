import type { TSESLint, TSESTree } from '@typescript-eslint/utils';

const getStandaloneRemovalRange = (
  text: string,
  first: TSESTree.Comment,
  last: TSESTree.Comment,
  afterOnLastLine: string
): [number, number] => {
  let start = first.range[0] - first.loc.start.column;
  let end = last.range[1] + afterOnLastLine.length;

  if (text.startsWith('\r\n', end)) {
    end += 2;
  } else if (text[end] === '\n') {
    end += 1;
  } else if (start > 0) {
    if (text.slice(start - 2, start) === '\r\n') {
      start -= 2;
    } else if (text[start - 1] === '\n') {
      start -= 1;
    }
  }

  return [start, end];
};

/** Computes the exact character range to delete a comment block cleanly. */
export const getCommentRemovalRange = (
  sourceCode: TSESLint.SourceCode,
  comments: readonly TSESTree.Comment[]
): [number, number] => {
  const first = comments[0];
  const last = comments[comments.length - 1];
  const text = sourceCode.text;
  const firstLine = sourceCode.lines[first.loc.start.line - 1] ?? '';
  const lastLine = sourceCode.lines[last.loc.end.line - 1] ?? '';
  const beforeOnFirstLine = firstLine.slice(0, first.loc.start.column);
  const afterOnLastLine = lastLine.slice(last.loc.end.column);

  if (beforeOnFirstLine.trim() === '' && afterOnLastLine.trim() === '') {
    return getStandaloneRemovalRange(text, first, last, afterOnLastLine);
  }

  if (afterOnLastLine.trim() === '') {
    const leadingSpaces = beforeOnFirstLine.length - beforeOnFirstLine.trimEnd().length;
    return [first.range[0] - leadingSpaces, last.range[1]];
  }

  if (beforeOnFirstLine.trim() === '') {
    const trailingSpaces = afterOnLastLine.length - afterOnLastLine.trimStart().length;
    return [first.range[0], last.range[1] + trailingSpaces];
  }

  const hasSpaceBefore = text[first.range[0] - 1] === ' ';
  const hasSpaceAfter = text[last.range[1]] === ' ';
  if (hasSpaceBefore && hasSpaceAfter) {
    return [first.range[0], last.range[1] + 1];
  }

  return [first.range[0], last.range[1]];
};

const PAREN_METADATA_PREFIX = /^(?:[ \t]*\([^)\r\n]*\))+/u;

/** Returns insertion offset after a keyword and its parenthesized tags. */
export const getTodoInsertPosition = (
  comment: TSESTree.Comment,
  matchIndex: number,
  matchLength: number
): number => {
  const afterKeyword = matchIndex + matchLength;
  const parenMatch = PAREN_METADATA_PREFIX.exec(comment.value.slice(afterKeyword));
  const extraLength = parenMatch ? parenMatch[0].length : 0;
  return comment.range[0] + 2 + afterKeyword + extraLength;
};
