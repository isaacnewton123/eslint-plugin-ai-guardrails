import type { TSESTree } from '@typescript-eslint/utils';
import type { CommentBlock } from './comment-blocks';

const MAX_HEURISTIC_LINE_LENGTH = 512;
const ARROW_WINDOW = 120;

const DIRECTIVE_REGEX =
  /^(?:eslint-[a-z-]+|@ts-[a-z-]+|\/\s*<reference\b|prettier-ignore\b|biome-ignore\b|(?:v8|c8|istanbul)\s+ignore\b)/iu;

const RATIONALE_MARKERS = new Set([
  'because',
  'since',
  'due',
  'avoid',
  'prevent',
  'workaround',
  'otherwise',
  'unless',
  'instead',
  'compat',
  'legacy',
  'quirk',
  'safeguard'
]);

const DECL_ASSIGN_REGEX =
  /\b(?:const|let|var)\s+(?:[A-Za-z_$][\w$]*(?:\s*:\s*[^=:\n]+)?|[[{][^\]}\n]+[\]}])\s*=/u;
const FUNCTION_DECL_REGEX = /\bfunction\*?\s+[A-Za-z_$][\w$]*\s*\(/u;
const FUNCTION_EXPR_REGEX = /\bfunction\s*\([^()]*\)\s*\{/u;
const CLASS_DECL_REGEX =
  /\bclass\s+[A-Za-z_$][\w$]*(?:\s+(?:extends|implements)\s+[A-Za-z_$][\w$]*|\s*\{)/u;
const INTERFACE_DECL_REGEX =
  /\binterface\s+[A-Za-z_$][\w$]*(?:\s+extends\s+[A-Za-z_$][\w$]*|\s*\{)/u;
const TYPE_ALIAS_REGEX = /\btype\s+[A-Za-z_$][\w$]*(?:\s*<[^<>]+>)?\s*=/u;
const ENUM_DECL_REGEX = /\benum\s+[A-Za-z_$][\w$]*\s*\{/u;
const IMPORT_STMT_REGEX =
  /\bimport\s+(?:type\s+)?(?:\{[^{}]*\}|\*\s+as\s+[A-Za-z_$][\w$]*|[A-Za-z_$][\w$]*)\s+from\s+['"]/u;
const EXPORT_DECL_REGEX =
  /\bexport\s+(?:default\s+)?(?:const|let|var|function|class|interface|type|enum)\b/u;
const EXPORT_LIST_REGEX = /\bexport\s+\{[^{}]*\}/u;
const CONTROL_EQ_REGEX = /^\s*(?:if|else\s+if|while)\s*\([^()]*(?<![=])(?:===|!==)(?![=])[^()]*\)/u;
const RETURN_EQ_REGEX = /^\s*return\s+[^;]*(?<![=])(?:===|!==)(?![=])[^;]*;\s*$/u;
const STMT_EQ_REGEX = /^\s*[A-Za-z_$][\w$.]*\s*(?<![=])(?:===|!==)(?![=])\s*[^=\n]+;\s*$/u;

const ARROW_ASSIGN_BEFORE_REGEX = /=\s*(?:async\s+)?(?:\([^()]*\)|[A-Za-z_$][\w$]*)$/u;
const ARROW_IDENT_BEFORE_REGEX = /(?:^|[\s=(,])(?:async\s+)?[A-Za-z_$][\w$]*$/u;
const ARROW_PARAM_REGEX = /^[A-Za-z_$][\w$]*(?:\s*:\s*[^,()]+)?$/u;
const ARROW_EXPR_START_REGEX = /^[A-Za-z0-9_$({['"`]/u;

const TODO_MARKER_REGEX = /(?<![A-Za-z0-9_])(?:TODO|FIXME|HACK)(?![A-Za-z0-9_])/iu;
const TRACKING_REF_REGEX =
  /https?:\/\/\S+|#[0-9]+|\b[A-Z][A-Z0-9]+-[0-9]+\b|\b\d{4}-\d{2}-\d{2}\b|\(@[A-Za-z][A-Za-z0-9_-]*\)/u;

const stripCommentPrefix = (lineStr: string): string => {
  const trimmed = lineStr.trim();
  if (trimmed.startsWith('//') || trimmed.startsWith('/*')) {
    return trimmed.slice(2).trimStart();
  }
  if (trimmed.startsWith('*')) {
    return trimmed.slice(1).trimStart();
  }
  return trimmed;
};

const hasValidArrowParamList = (before: string): boolean => {
  if (!before.endsWith(')')) return false;
  const openIdx = before.lastIndexOf('(');
  if (openIdx === -1) return false;
  const inner = before.slice(openIdx + 1, -1).trim();
  if (inner === '') return true;
  return inner.split(',').every((part) => ARROW_PARAM_REGEX.test(part.trim()));
};

const hasArrowFunctionCode = (line: string): boolean => {
  let searchFrom = 0;
  while (searchFrom < line.length) {
    const arrowIdx = line.indexOf('=>', searchFrom);
    if (arrowIdx === -1) return false;

    const before = line.slice(Math.max(0, arrowIdx - ARROW_WINDOW), arrowIdx).trimEnd();
    const after = line.slice(arrowIdx + 2, arrowIdx + 2 + ARROW_WINDOW).trimStart();

    if (ARROW_ASSIGN_BEFORE_REGEX.test(before)) return true;
    if (after.startsWith('{')) {
      if (hasValidArrowParamList(before) || ARROW_IDENT_BEFORE_REGEX.test(before)) {
        return true;
      }
    } else if (ARROW_EXPR_START_REGEX.test(after) && hasValidArrowParamList(before)) {
      return true;
    }

    searchFrom = arrowIdx + 2;
  }
  return false;
};

const isCodeLikeLine = (rawLine: string): boolean => {
  const trimmed = rawLine.trim();
  if (trimmed.length === 0 || isDirectiveComment(trimmed)) return false;

  const line =
    trimmed.length > MAX_HEURISTIC_LINE_LENGTH
      ? trimmed.slice(0, MAX_HEURISTIC_LINE_LENGTH)
      : trimmed;

  if (line.includes('=>') && hasArrowFunctionCode(line)) return true;
  if (line.includes('=') && DECL_ASSIGN_REGEX.test(line)) return true;
  if (
    line.includes('function') &&
    line.includes('(') &&
    (FUNCTION_DECL_REGEX.test(line) || FUNCTION_EXPR_REGEX.test(line))
  ) {
    return true;
  }
  if (line.includes('class') && CLASS_DECL_REGEX.test(line)) return true;
  if (line.includes('interface') && INTERFACE_DECL_REGEX.test(line)) return true;
  if (line.includes('type') && line.includes('=') && TYPE_ALIAS_REGEX.test(line)) return true;
  if (line.includes('enum') && line.includes('{') && ENUM_DECL_REGEX.test(line)) return true;
  if (line.includes('import') && line.includes('from') && IMPORT_STMT_REGEX.test(line)) {
    return true;
  }
  if (line.includes('export') && (EXPORT_DECL_REGEX.test(line) || EXPORT_LIST_REGEX.test(line))) {
    return true;
  }
  if (
    (line.includes('===') || line.includes('!==')) &&
    (CONTROL_EQ_REGEX.test(line) || RETURN_EQ_REGEX.test(line) || STMT_EQ_REGEX.test(line))
  ) {
    return true;
  }
  return false;
};

/** Checks whether comment text is a recognized directive. */
export const isDirectiveComment = (commentValue: string): boolean =>
  DIRECTIVE_REGEX.test(commentValue.trim());

/** Checks whether a source line starts with a recognized directive. */
export const isDirectiveLine = (lineStr: string): boolean =>
  DIRECTIVE_REGEX.test(stripCommentPrefix(lineStr));

/** Detects whether comment text looks like commented-out code. */
export const isCommentedOutCode = (commentValue: string): boolean => {
  if (isDirectiveComment(commentValue)) return false;

  let start = 0;
  while (start <= commentValue.length) {
    const newlineIdx = commentValue.indexOf('\n', start);
    const end = newlineIdx === -1 ? commentValue.length : newlineIdx;
    const rawLine = commentValue.slice(start, end);
    const cleaned = rawLine.trimStart().startsWith('*') ? rawLine.trimStart().slice(1) : rawLine;
    if (isCodeLikeLine(cleaned)) return true;
    if (newlineIdx === -1) break;
    start = newlineIdx + 1;
  }
  return false;
};

/** Checks whether a line contains a tracked task marker with a reference. */
export const isTrackedTodoLine = (lineStr: string): boolean =>
  TODO_MARKER_REGEX.test(lineStr) && TRACKING_REF_REGEX.test(lineStr);

/** Returns true when a single comment token is a JSDoc block comment. */
export const isJsDocComment = (comment: TSESTree.Comment): boolean =>
  comment.type === 'Block' && comment.value.startsWith('*');

/** Returns true when a comment block is a single JSDoc block comment. */
export const isJsDocBlock = (block: CommentBlock): boolean =>
  block.comments.length === 1 && isJsDocComment(block.comments[0]);

/** Returns true when comment words include a rationale marker. */
export const hasRationaleMarker = (words: ReadonlySet<string>): boolean => {
  for (const word of words) {
    if (RATIONALE_MARKERS.has(word)) return true;
  }
  return false;
};

/** Checks whether any comment or its source lines match ignorePattern. */
export const matchesIgnorePattern = (
  comments: readonly TSESTree.Comment[],
  lines: readonly string[],
  ignorePattern: RegExp | undefined
): boolean => {
  if (!ignorePattern) return false;
  for (const comment of comments) {
    if (ignorePattern.test(comment.value)) return true;
    for (let line = comment.loc.start.line; line <= comment.loc.end.line; line++) {
      const lineStr = lines[line - 1];
      if (lineStr !== undefined && ignorePattern.test(lineStr)) return true;
    }
  }
  return false;
};
