import { TSESLint, TSESTree } from '@typescript-eslint/utils';
import { type CommentBlock, groupCommentBlocks } from './utils/comment-blocks';
import { getCommentRemovalRange } from './utils/comment-fix';
import {
  hasRationaleMarker,
  isCommentedOutCode,
  isDirectiveComment,
  isDirectiveLine,
  isJsDocBlock,
  isJsDocComment,
  isTrackedTodoLine,
  matchesIgnorePattern
} from './utils/comment-heuristics';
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
  resolveFollowingTargetNode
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

const MAX_TRIGGER_WORD_COMMENT_LENGTH = 10;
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

interface CollectedCommentLines {
  commentedLineNumbers: Set<number>;
  directiveLineNumbers: Set<number>;
}

const collectCommentLinesAndReportCode = (
  allComments: TSESTree.Comment[],
  sourceCode: TSESLint.SourceCode,
  options: ResolvedObviousCommentsOptions,
  context: RuleContext
): CollectedCommentLines => {
  const commentedLineNumbers = new Set<number>();
  const directiveLineNumbers = new Set<number>();

  for (const comment of allComments) {
    const isDirective = isDirectiveComment(comment.value);
    for (let i = comment.loc.start.line; i <= comment.loc.end.line; i++) {
      commentedLineNumbers.add(i);
      if (isDirective) directiveLineNumbers.add(i);
    }

    if (
      !options.checkCommentedOutCode ||
      isDirective ||
      isJsDocComment(comment) ||
      matchesIgnorePattern([comment], sourceCode.lines, options.ignorePattern)
    ) {
      continue;
    }

    if (isCommentedOutCode(comment.value)) {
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

  return { commentedLineNumbers, directiveLineNumbers };
};

const reportHorizontalAndDensity = (
  lines: string[],
  collected: CollectedCommentLines,
  options: ResolvedObviousCommentsOptions,
  context: RuleContext
): void => {
  const { commentedLineNumbers, directiveLineNumbers } = collected;

  if (options.checkLineLength) {
    for (const lineNum of commentedLineNumbers) {
      const lineStr = lines[lineNum - 1];
      if (lineStr.length <= options.maxLineLength) continue;
      if (directiveLineNumbers.has(lineNum) || isDirectiveLine(lineStr)) continue;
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
  targetNode: TSESTree.Node | undefined,
  options: ResolvedObviousCommentsOptions,
  context: RuleContext
): void => {
  if (!options.checkVerticalLimits) return;

  const blockLineCount = block.endLine - block.startLine + 1;
  if (blockLineCount <= Math.min(options.maxInlineLines, options.maxDocstringLines)) {
    return;
  }

  const isDocstring = isJsDocBlock(block) || isDocstringTargetNode(targetNode);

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
  targetNode: TSESTree.Node | undefined,
  statementTokenCache: Map<TSESTree.Node, StatementTokenState>,
  visitorKeys: VisitorKeysMap | undefined,
  sourceCode: TSESLint.SourceCode,
  options: ResolvedObviousCommentsOptions,
  context: RuleContext
): void => {
  if (!targetNode?.loc || targetNode.loc.start.line !== block.endLine + 1) {
    return;
  }
  if (block.comments.some((comment) => isJsDocComment(comment))) return;
  if (matchesIgnorePattern(block.comments, sourceCode.lines, options.ignorePattern)) return;

  const nonDirectiveComments = block.comments.filter((c) => !isDirectiveComment(c.value));
  if (nonDirectiveComments.length === 0) return;

  const combinedCommentText = nonDirectiveComments.map((c) => c.value).join(' ');
  const commentWords = new Set(extractWords(combinedCommentText));
  if (commentWords.size === 0 || hasRationaleMarker(commentWords)) return;

  const obviousIncrementComment =
    isIncrementLikeStatement(targetNode) &&
    (commentWords.has('increase') || commentWords.has('increment') || commentWords.has('counter'));

  const hasTriggerWords =
    commentWords.size <= MAX_TRIGGER_WORD_COMMENT_LENGTH &&
    TRIGGER_WORDS.some((word) => commentWords.has(word));
  const isObvious =
    obviousIncrementComment ||
    (hasTriggerWords &&
      hasTokenOverlap(targetNode, commentWords, statementTokenCache, visitorKeys)) ||
    hasHighOverlapRatio(targetNode, commentWords, statementTokenCache, visitorKeys);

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
  sourceCode: TSESLint.SourceCode,
  options: ResolvedObviousCommentsOptions,
  context: RuleContext
): void => {
  const blocks = groupCommentBlocks(allComments, sourceCode.lines);
  const visitorKeys = sourceCode.visitorKeys as VisitorKeysMap | undefined;
  const statementTokenCache = new Map<TSESTree.Node, StatementTokenState>();
  const minVerticalLimit = Math.min(options.maxInlineLines, options.maxDocstringLines);

  for (const block of blocks) {
    const blockLineCount = block.endLine - block.startLine + 1;
    const needsVerticalCheck = options.checkVerticalLimits && blockLineCount > minVerticalLimit;
    const needsTargetNode = needsVerticalCheck || options.checkObviousComments;
    const lastComment = block.comments[block.comments.length - 1];
    const targetNode = needsTargetNode
      ? resolveFollowingTargetNode(sourceCode, lastComment)
      : undefined;

    if (needsVerticalCheck) {
      reportVerticalLimit(block, targetNode, options, context);
    }
    if (options.checkObviousComments) {
      reportObviousComment(
        block,
        targetNode,
        statementTokenCache,
        visitorKeys,
        sourceCode,
        options,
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
      Program() {
        const allComments = sourceCode.getAllComments();
        if (allComments.length === 0) return;

        const collected = collectCommentLinesAndReportCode(
          allComments,
          sourceCode,
          options,
          context
        );
        reportHorizontalAndDensity(sourceCode.lines, collected, options, context);

        if (options.checkVerticalLimits || options.checkObviousComments) {
          inspectCommentBlocks(allComments, sourceCode, options, context);
        }
      }
    };
  }
};

/** ESLint rule enforcing comment density, length, and quality standards. */
export default rule;
