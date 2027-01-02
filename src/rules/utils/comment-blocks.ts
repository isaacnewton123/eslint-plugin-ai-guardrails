import type { TSESTree } from '@typescript-eslint/utils';

/** Contiguous group of comments separated only by blank or whitespace lines. */
export interface CommentBlock {
  comments: TSESTree.Comment[];
  startLine: number;
  endLine: number;
  loc: TSESTree.SourceLocation;
}

const makeBlock = (comments: TSESTree.Comment[]): CommentBlock => {
  const first = comments[0];
  const last = comments[comments.length - 1];
  return {
    comments,
    startLine: first.loc.start.line,
    endLine: last.loc.end.line,
    loc: { start: first.loc.start, end: last.loc.end }
  };
};

const hasOnlyWhitespaceBetween = (
  lines: string[],
  startExclusive: number,
  endExclusive: number
): boolean => {
  for (let i = startExclusive + 1; i < endExclusive; i++) {
    if (lines[i - 1].trim() !== '') return false;
  }
  return true;
};

/** Groups adjacent comments separated only by whitespace into blocks. */
export const groupCommentBlocks = (
  allComments: TSESTree.Comment[],
  lines: string[]
): CommentBlock[] => {
  const blocks: CommentBlock[] = [];
  let currentBlock: TSESTree.Comment[] = [];

  for (const comment of allComments) {
    if (currentBlock.length === 0) {
      currentBlock.push(comment);
      continue;
    }

    const prev = currentBlock[currentBlock.length - 1];
    if (hasOnlyWhitespaceBetween(lines, prev.loc.end.line, comment.loc.start.line)) {
      currentBlock.push(comment);
    } else {
      blocks.push(makeBlock(currentBlock));
      currentBlock = [comment];
    }
  }

  if (currentBlock.length > 0) {
    blocks.push(makeBlock(currentBlock));
  }

  return blocks;
};
