import { TSESLint, TSESTree } from '@typescript-eslint/utils';
import { resolveSourceCode } from './utils/source-code';
import {
  type StatementTokenState,
  type VisitorKeysMap,
  extractWords,
  hasTokenOverlap,
  isFunctionNode,
  isIncrementLikeStatement
} from './utils/comment-ast';

type MessageIds =
  | 'densityLimit'
  | 'horizontalLimit'
  | 'verticalLimitDocstring'
  | 'verticalLimitInline'
  | 'commentedOutCode'
  | 'obviousComment';

type Options = [];

const TRIGGER_WORDS = ['set', 'assign', 'increase', 'increment', 'decrease', 'decrement', 'counter'];
const COMMENTED_CODE_REGEX = /(?:const|let|var|function|class|interface|type|import|export)\s+\w+|(?:=>)|(?:===|!==)/i;

interface CommentBlock {
  comments: TSESTree.Comment[];
  startLine: number;
  endLine: number;
  loc: TSESTree.SourceLocation;
}

type RuleContext = TSESLint.RuleContext<MessageIds, Options>;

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

const collectCommentLinesAndReportCode = (
  allComments: TSESTree.Comment[],
  context: RuleContext
): Set<number> => {
  const commentedLineNumbers = new Set<number>();

  for (const comment of allComments) {
    for (let i = comment.loc.start.line; i <= comment.loc.end.line; i++) {
      commentedLineNumbers.add(i);
    }

    if (COMMENTED_CODE_REGEX.test(comment.value)) {
      const trimmed = comment.value.trim();
      if (!trimmed.startsWith('eslint-') && !trimmed.startsWith('@ts-')) {
        context.report({ loc: comment.loc, messageId: 'commentedOutCode' });
      }
    }
  }

  return commentedLineNumbers;
};

const reportHorizontalAndDensity = (
  lines: string[],
  commentedLineNumbers: Set<number>,
  program: TSESTree.Program,
  context: RuleContext
): void => {
  for (const lineNum of commentedLineNumbers) {
    const lineStr = lines[lineNum - 1];
    if (lineStr.length > 80) {
      context.report({
        loc: { start: { line: lineNum, column: 0 }, end: { line: lineNum, column: lineStr.length } },
        messageId: 'horizontalLimit'
      });
    }
  }

  const totalLines = lines.length;
  const density = (commentedLineNumbers.size / totalLines) * 100;
  const densityThreshold = totalLines < 50 ? 30 : 20;

  if (density > densityThreshold) {
    context.report({ node: program, messageId: 'densityLimit', data: { percent: density.toFixed(1) } });
  }
};

const hasOnlyWhitespaceBetween = (lines: string[], startExclusive: number, endExclusive: number): boolean => {
  for (let i = startExclusive + 1; i < endExclusive; i++) {
    if (lines[i - 1].trim() !== '') return false;
  }
  return true;
};

const groupCommentBlocks = (allComments: TSESTree.Comment[], lines: string[]): CommentBlock[] => {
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

const reportVerticalLimit = (
  block: CommentBlock,
  isOutsidePrevStatement: boolean,
  nextStatement: TSESTree.ProgramStatement | undefined,
  context: RuleContext
): void => {
  const blockLineCount = block.endLine - block.startLine + 1;
  const isDocstring = isOutsidePrevStatement && isFunctionNode(nextStatement);

  if (isDocstring && blockLineCount > 10) {
    context.report({ loc: block.loc, messageId: 'verticalLimitDocstring', data: { lines: blockLineCount } });
  } else if (!isDocstring && blockLineCount > 3) {
    context.report({ loc: block.loc, messageId: 'verticalLimitInline', data: { lines: blockLineCount } });
  }
};

const reportObviousComment = (
  block: CommentBlock,
  isOutsidePrevStatement: boolean,
  nextStatement: TSESTree.ProgramStatement | undefined,
  statementTokenCache: Map<TSESTree.Node, StatementTokenState>,
  visitorKeys: VisitorKeysMap | undefined,
  context: RuleContext
): void => {
  if (
    !isOutsidePrevStatement ||
    !nextStatement?.loc ||
    nextStatement.loc.start.line !== block.endLine + 1
  ) {
    return;
  }

  const combinedCommentText = block.comments.map((c) => c.value).join(' ');
  const commentWords = new Set(extractWords(combinedCommentText));
  if (commentWords.size === 0) return;

  const obviousIncrementComment =
    isIncrementLikeStatement(nextStatement) &&
    (commentWords.has('increase') || commentWords.has('increment') || commentWords.has('counter'));

  if (obviousIncrementComment) {
    context.report({ loc: block.loc, messageId: 'obviousComment' });
    return;
  }

  const hasTriggerWords = TRIGGER_WORDS.some((word) => commentWords.has(word));
  if (
    (hasTriggerWords || commentWords.size <= 6) &&
    hasTokenOverlap(nextStatement, commentWords, statementTokenCache, visitorKeys)
  ) {
    context.report({ loc: block.loc, messageId: 'obviousComment' });
  }
};

const rule: TSESLint.RuleModule<MessageIds, Options> = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Strict, multi-faceted rule enforcing professional comment standards.'
    },
    schema: [],
    messages: {
      densityLimit: 'Comment density exceeds the allowed limit ({{percent}}%). Code should be self-documenting.',
      horizontalLimit: 'Comment line exceeds 80 characters. Please wrap the text.',
      verticalLimitDocstring: 'Too many consecutive comment lines for a docstring (found {{lines}}, max 10). Please move extensive explanations to external documentation or link the code.',
      verticalLimitInline: 'Too many consecutive comment lines for inline logic (found {{lines}}, max 3). Please move extensive explanations to external documentation or link the code.',
      commentedOutCode: 'Commented-out code detected. Please use Version Control (Git) to track historical code and remove this.',
      obviousComment: 'Comment repeats the code\'s function. Prioritize explaining "Why" instead of "What", or remove it.'
    }
  },
  defaultOptions: [],
  create(context) {
    const sourceCode = resolveSourceCode(context);
    const lines = sourceCode.lines;

    return {
      Program(program) {
        const allComments = sourceCode.getAllComments();
        if (allComments.length === 0) return;

        const commentedLineNumbers = collectCommentLinesAndReportCode(allComments, context);
        reportHorizontalAndDensity(lines, commentedLineNumbers, program, context);

        const blocks = groupCommentBlocks(allComments, lines);
        // Only top-level program.body statements are checked so nested inline
        // explanations inside functions avoid false obvious-comment positives.
        const statements = program.body;
        const visitorKeys = sourceCode.visitorKeys as VisitorKeysMap | undefined;
        const statementTokenCache = new Map<TSESTree.Node, StatementTokenState>();
        let stmtIndex = 0;

        for (const block of blocks) {
          while (
            stmtIndex < statements.length &&
            (!statements[stmtIndex].loc || statements[stmtIndex].loc.start.line <= block.endLine)
          ) {
            stmtIndex += 1;
          }

          const nextStatement = stmtIndex < statements.length ? statements[stmtIndex] : undefined;
          const prevStatement = stmtIndex > 0 ? statements[stmtIndex - 1] : undefined;
          // Skip comments inside a prior statement's span so inner comments
          // are never misattributed to the next top-level statement.
          const isOutsidePrevStatement =
            !prevStatement?.loc || block.endLine > prevStatement.loc.end.line;

          reportVerticalLimit(block, isOutsidePrevStatement, nextStatement, context);
          reportObviousComment(
            block,
            isOutsidePrevStatement,
            nextStatement,
            statementTokenCache,
            visitorKeys,
            context
          );
        }
      }
    };
  }
};

/** ESLint rule enforcing comment density, length, and quality standards. */
export default rule;
