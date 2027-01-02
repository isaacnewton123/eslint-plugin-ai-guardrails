import { TSESLint, TSESTree } from '@typescript-eslint/utils';
import { type CommentBlock, groupCommentBlocks } from './utils/comment-blocks';
import { getCommentRemovalRange } from './utils/comment-fix';
import { isCommentedOutCode, isJsDocBlock, isTrackedTodoLine } from './utils/comment-heuristics';
import { getRuleDocUrl } from './utils/docs-url';
import {
  DEFAULT_OBVIOUS_COMMENTS_OPTIONS,
  OBVIOUS_COMMENTS_SCHEMA,
  type NoAiObviousCommentsOptions,
  type ResolvedObviousCommentsOptions,
  resolveObviousCommentsOptions
} from './utils/obvious-comments-options';
import { getFirstLineLoc } from './utils/report-loc';
import { resolveSourceCode } from './utils/source-code';
import {
  type StatementTokenState,
  type VisitorKeysMap,
  extractWords,
  hasHighOverlapRatio,
  hasTokenOverlap,
  isDocstringTargetNode,
  isIncrementLikeStatement,
  isPrecedingClassMethod
} from './utils/comment-ast';

type MessageIds =
  | 'densityLimit'
  | 'horizontalLimit'
  | 'verticalLimitDocstring'
  | 'verticalLimitInline'
  | 'commentedOutCode'
  | 'obviousComment'
  | 'removeCommentedOutCode'
  | 'removeObviousComment';

type Options = [NoAiObviousCommentsOptions];
type RuleContext = TSESLint.RuleContext<MessageIds, Options>;

const TRIGGER_WORDS = [
  'set',
  'assign',
  'increase',
  'increment',
  'decrease',
  'decrement',
  'counter'
];
const URL_REGEX = /https?:\/\/\S+/iu;

const collectCommentLinesAndReportCode = (
  allComments: TSESTree.Comment[],
  sourceCode: TSESLint.SourceCode,
  options: ResolvedObviousCommentsOptions,
  context: RuleContext
): Set<number> => {
  const commentedLineNumbers = new Set<number>();

  for (const comment of allComments) {
    for (let i = comment.loc.start.line; i <= comment.loc.end.line; i++) {
      commentedLineNumbers.add(i);
    }

    if (options.checkCommentedOutCode && isCommentedOutCode(comment.value)) {
      context.report({
        loc: comment.loc,
        messageId: 'commentedOutCode',
        suggest: [
          {
            messageId: 'removeCommentedOutCode',
            fix: (fixer) => fixer.removeRange(getCommentRemovalRange(sourceCode, [comment]))
          }
        ]
      });
    }
  }

  return commentedLineNumbers;
};

const reportHorizontalAndDensity = (
  lines: string[],
  commentedLineNumbers: Set<number>,
  options: ResolvedObviousCommentsOptions,
  context: RuleContext
): void => {
  if (options.checkLineLength) {
    for (const lineNum of commentedLineNumbers) {
      const lineStr = lines[lineNum - 1];
      if (lineStr.length <= options.maxLineLength) continue;
      if (options.ignoreUrls && URL_REGEX.test(lineStr)) continue;
      if (isTrackedTodoLine(lineStr)) continue;
      if (options.ignorePattern && options.ignorePattern.test(lineStr)) continue;

      context.report({
        loc: {
          start: { line: lineNum, column: 0 },
          end: { line: lineNum, column: lineStr.length }
        },
        messageId: 'horizontalLimit',
        data: { max: String(options.maxLineLength) }
      });
    }
  }

  if (options.checkDensity) {
    const totalLines = lines.length;
    const density = (commentedLineNumbers.size / totalLines) * 100;
    const densityThreshold =
      totalLines < options.smallFileLineThreshold
        ? options.maxSmallFileDensity
        : options.maxDensity;

    if (density > densityThreshold) {
      context.report({
        loc: getFirstLineLoc(lines),
        messageId: 'densityLimit',
        data: {
          percent: density.toFixed(1),
          max: String(densityThreshold)
        }
      });
    }
  }
};

const reportVerticalLimit = (
  block: CommentBlock,
  isOutsidePrevStatement: boolean,
  prevStatement: TSESTree.ProgramStatement | undefined,
  nextStatement: TSESTree.ProgramStatement | undefined,
  lines: readonly string[],
  options: ResolvedObviousCommentsOptions,
  context: RuleContext
): void => {
  if (!options.checkVerticalLimits) return;

  const blockLineCount = block.endLine - block.startLine + 1;
  const isDocstring =
    isJsDocBlock(block) ||
    (isOutsidePrevStatement && isDocstringTargetNode(nextStatement)) ||
    (!isOutsidePrevStatement && isPrecedingClassMethod(prevStatement, block.endLine, lines));

  if (isDocstring && blockLineCount > options.maxDocstringLines) {
    context.report({
      loc: block.loc,
      messageId: 'verticalLimitDocstring',
      data: {
        lines: String(blockLineCount),
        max: String(options.maxDocstringLines)
      }
    });
  } else if (!isDocstring && blockLineCount > options.maxInlineLines) {
    context.report({
      loc: block.loc,
      messageId: 'verticalLimitInline',
      data: {
        lines: String(blockLineCount),
        max: String(options.maxInlineLines)
      }
    });
  }
};

const reportObviousComment = (
  block: CommentBlock,
  isOutsidePrevStatement: boolean,
  nextStatement: TSESTree.ProgramStatement | undefined,
  statementTokenCache: Map<TSESTree.Node, StatementTokenState>,
  visitorKeys: VisitorKeysMap | undefined,
  sourceCode: TSESLint.SourceCode,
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

  const hasTriggerWords = TRIGGER_WORDS.some((word) => commentWords.has(word));
  const isObvious =
    obviousIncrementComment ||
    (hasTriggerWords &&
      hasTokenOverlap(nextStatement, commentWords, statementTokenCache, visitorKeys)) ||
    hasHighOverlapRatio(nextStatement, commentWords, statementTokenCache, visitorKeys);

  if (isObvious) {
    context.report({
      loc: block.loc,
      messageId: 'obviousComment',
      suggest: [
        {
          messageId: 'removeObviousComment',
          fix: (fixer) => fixer.removeRange(getCommentRemovalRange(sourceCode, block.comments))
        }
      ]
    });
  }
};

const inspectCommentBlocks = (
  allComments: TSESTree.Comment[],
  program: TSESTree.Program,
  sourceCode: TSESLint.SourceCode,
  options: ResolvedObviousCommentsOptions,
  context: RuleContext
): void => {
  const blocks = groupCommentBlocks(allComments, sourceCode.lines);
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

    reportVerticalLimit(
      block,
      isOutsidePrevStatement,
      prevStatement,
      nextStatement,
      sourceCode.lines,
      options,
      context
    );
    if (options.checkObviousComments) {
      reportObviousComment(
        block,
        isOutsidePrevStatement,
        nextStatement,
        statementTokenCache,
        visitorKeys,
        sourceCode,
        context
      );
    }
  }
};

const rule: TSESLint.RuleModule<MessageIds, Options> = {
  meta: {
    type: 'problem',
    hasSuggestions: true,
    docs: {
      description: 'Strict, multi-faceted rule enforcing professional comment standards.',
      url: getRuleDocUrl('no-ai-obvious-comments')
    },
    schema: OBVIOUS_COMMENTS_SCHEMA,
    messages: {
      densityLimit:
        'Comment density exceeds the allowed limit ({{percent}}%, max {{max}}%). Code should be self-documenting.',
      horizontalLimit: 'Comment line exceeds {{max}} characters. Please wrap the text.',
      verticalLimitDocstring:
        'Too many consecutive comment lines for a docstring (found {{lines}}, max {{max}}). Please move extensive explanations to external documentation or link the code.',
      verticalLimitInline:
        'Too many consecutive comment lines for inline logic (found {{lines}}, max {{max}}). Please move extensive explanations to external documentation or link the code.',
      commentedOutCode:
        'Commented-out code detected. Please use Version Control (Git) to track historical code and remove this.',
      obviousComment:
        'Comment repeats the code\'s function. Prioritize explaining "Why" instead of "What", or remove it.',
      removeCommentedOutCode: 'Remove commented-out code.',
      removeObviousComment: 'Remove obvious comment.'
    }
  },
  defaultOptions: [DEFAULT_OBVIOUS_COMMENTS_OPTIONS],
  create(context) {
    const sourceCode = resolveSourceCode(context);
    const options = resolveObviousCommentsOptions(context.options[0]);

    return {
      Program(program) {
        const allComments = sourceCode.getAllComments();
        if (allComments.length === 0) return;

        const commentedLineNumbers = collectCommentLinesAndReportCode(
          allComments,
          sourceCode,
          options,
          context
        );
        reportHorizontalAndDensity(sourceCode.lines, commentedLineNumbers, options, context);

        if (options.checkVerticalLimits || options.checkObviousComments) {
          inspectCommentBlocks(allComments, program, sourceCode, options, context);
        }
      }
    };
  }
};

/** ESLint rule enforcing comment density, length, and quality standards. */
export default rule;
