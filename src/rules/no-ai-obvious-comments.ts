import { TSESLint, TSESTree } from '@typescript-eslint/utils';
import { resolveSourceCode } from './utils/source-code';

type AstChild =
  | TSESTree.Node
  | TSESTree.Node[]
  | string
  | number
  | boolean
  | null
  | undefined;

const isAstNode = (value: AstChild): value is TSESTree.Node =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  'type' in value;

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

const extractWords = (input: string): string[] =>
  input
    .toLowerCase()
    .replace(/[^a-z0-9_]+/gu, ' ')
    .split(/\s+/u)
    .filter(Boolean);

const collectIdentifiersAndStrings = (node: TSESTree.Node): Set<string> => {
  const values = new Set<string>();
  const stack: TSESTree.Node[] = [node];

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;

    if (current.type === 'Identifier') {
      values.add(current.name.toLowerCase());
    }

    if (current.type === 'Literal' && typeof current.value === 'string') {
      for (const word of extractWords(current.value)) {
        values.add(word);
      }
    }

    const record = current as unknown as Record<string, AstChild>;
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
  }

  return values;
};

const isIncrementLikeStatement = (statement: TSESTree.Statement): boolean => {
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

const isFunctionNode = (node: TSESTree.Node | null | undefined): boolean => {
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

type CommentBlock = { comments: TSESTree.Comment[]; startLine: number; endLine: number };
type RuleContext = TSESLint.RuleContext<MessageIds, Options>;

const makeBlock = (comments: TSESTree.Comment[]): CommentBlock => ({
  comments,
  startLine: comments[0].loc.start.line,
  endLine: comments[comments.length - 1].loc.end.line
});

const getBlockLoc = (block: CommentBlock) => ({
  start: block.comments[0].loc.start,
  end: block.comments[block.comments.length - 1].loc.end
});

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
  nextStatement: TSESTree.ProgramStatement | undefined,
  context: RuleContext
): void => {
  const blockLineCount = block.endLine - block.startLine + 1;
  const isDocstring = isFunctionNode(nextStatement);

  if (isDocstring && blockLineCount > 10) {
    context.report({ loc: getBlockLoc(block), messageId: 'verticalLimitDocstring', data: { lines: blockLineCount } });
  } else if (!isDocstring && blockLineCount > 3) {
    context.report({ loc: getBlockLoc(block), messageId: 'verticalLimitInline', data: { lines: blockLineCount } });
  }
};

const isAdjacentToStatement = (lines: string[], blockEndLine: number, stmtStartLine: number): boolean => {
  for (let i = blockEndLine + 1; i < stmtStartLine; i++) {
    if (lines[i - 1].trim() === '') return false;
  }
  return true;
};

const reportObviousComment = (
  block: CommentBlock,
  nextStatement: TSESTree.ProgramStatement | undefined,
  lines: string[],
  context: RuleContext
): void => {
  if (!nextStatement || !nextStatement.loc) return;
  if (!isAdjacentToStatement(lines, block.endLine, nextStatement.loc.start.line)) return;

  const combinedCommentText = block.comments.map((c) => c.value).join(' ');
  const commentWords = new Set(extractWords(combinedCommentText));
  if (commentWords.size === 0) return;

  const statementTokens = collectIdentifiersAndStrings(nextStatement);
  let overlap = 0;
  for (const word of commentWords) {
    if (statementTokens.has(word)) overlap++;
  }

  const hasTriggerWords = TRIGGER_WORDS.some((word) => commentWords.has(word));
  const obviousIncrementComment =
    isIncrementLikeStatement(nextStatement) &&
    (commentWords.has('increase') || commentWords.has('increment') || commentWords.has('counter'));

  if (obviousIncrementComment || (overlap >= 1 && (hasTriggerWords || commentWords.size <= 6))) {
    context.report({ loc: getBlockLoc(block), messageId: 'obviousComment' });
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
        const statements = program.body;

        for (const block of blocks) {
          const nextStatement = statements.find(
            (stmt) => stmt.loc && stmt.loc.start.line > block.endLine
          );
          reportVerticalLimit(block, nextStatement, context);
          reportObviousComment(block, nextStatement, lines, context);
        }
      }
    };
  }
};

export default rule;
