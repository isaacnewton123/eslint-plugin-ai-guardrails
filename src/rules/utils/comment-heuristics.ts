import type { CommentBlock } from './comment-blocks';

const CODE_PATTERNS: readonly RegExp[] = [
  /\b(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*(?::[^=\n]+)?=/u,
  /\b(?:const|let|var)\s*[[{][^\]}\n]+[\]}]\s*=/u,
  /\bfunction\*?\s+[A-Za-z_$][\w$]*\s*\(/u,
  /\bfunction\s*\([^)]*\)\s*\{/u,
  /\bclass\s+[A-Za-z_$][\w$]*(?:\s+(?:extends|implements)\s+[A-Za-z_$][\w$]*|\s*\{)/u,
  /\binterface\s+[A-Za-z_$][\w$]*(?:\s+extends\s+[A-Za-z_$][\w$]*|\s*\{)/u,
  /\btype\s+[A-Za-z_$][\w$]*\s*(?:<[^>\n]+>)?\s*=/u,
  /\benum\s+[A-Za-z_$][\w$]*\s*\{/u,
  /\bimport\s+(?:type\s+)?(?:\{[^}\n]*\}|\*\s+as\s+[A-Za-z_$][\w$]*|[A-Za-z_$][\w$]*)\s+from\s+['"]/u,
  /\bexport\s+(?:default\s+)?(?:const|let|var|function|class|interface|type|enum)\b/u,
  /\bexport\s+\{[^}\n]*\}/u,
  /(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*\{/u,
  /=\s*(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/u,
  /\(\s*(?:[A-Za-z_$][\w$]*(?:\s*:\s*[^,)\n]+)?(?:\s*,\s*[A-Za-z_$][\w$]*(?:\s*:\s*[^,)\n]+)?)*)?\s*\)\s*=>\s*[A-Za-z0-9_$({['"`]/u,
  /(?<![=])(?:===|!==)(?![=])/u
];

const TODO_MARKER_REGEX = /(?<![A-Za-z0-9_])(?:TODO|FIXME|HACK)(?![A-Za-z0-9_])/iu;
const TRACKING_REF_REGEX =
  /https?:\/\/\S+|#[0-9]+|\b[A-Z][A-Z0-9]+-[0-9]+\b|\b\d{4}-\d{2}-\d{2}\b|\(@[A-Za-z][A-Za-z0-9_-]*\)/u;

/** Detects whether comment text looks like commented-out code. */
export const isCommentedOutCode = (commentValue: string): boolean => {
  const trimmed = commentValue.trim();
  if (trimmed.startsWith('eslint-') || trimmed.startsWith('@ts-')) {
    return false;
  }
  return CODE_PATTERNS.some((pattern) => pattern.test(commentValue));
};

/** Checks whether a line contains a tracked task marker with a reference. */
export const isTrackedTodoLine = (lineStr: string): boolean =>
  TODO_MARKER_REGEX.test(lineStr) && TRACKING_REF_REGEX.test(lineStr);

/** Returns true when a comment block is a single JSDoc block comment. */
export const isJsDocBlock = (block: CommentBlock): boolean =>
  block.comments.length === 1 &&
  block.comments[0].type === 'Block' &&
  block.comments[0].value.startsWith('*');
