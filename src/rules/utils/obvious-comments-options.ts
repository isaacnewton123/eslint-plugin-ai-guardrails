import type { JSONSchema4 } from '@typescript-eslint/utils/json-schema';

/** User-configurable options for the `no-ai-obvious-comments` rule. */
export interface NoAiObviousCommentsOptions {
  maxLineLength?: number;
  maxDensity?: number;
  maxSmallFileDensity?: number;
  smallFileLineThreshold?: number;
  maxDocstringLines?: number;
  maxInlineLines?: number;
  ignoreUrls?: boolean;
  ignorePattern?: string;
  checkDensity?: boolean;
  checkLineLength?: boolean;
  checkVerticalLimits?: boolean;
  checkCommentedOutCode?: boolean;
  checkObviousComments?: boolean;
}

/** Normalized rule options with defaults applied and RegExp compiled. */
export interface ResolvedObviousCommentsOptions {
  maxLineLength: number;
  maxDensity: number;
  maxSmallFileDensity: number;
  smallFileLineThreshold: number;
  maxDocstringLines: number;
  maxInlineLines: number;
  ignoreUrls: boolean;
  ignorePattern?: RegExp;
  checkDensity: boolean;
  checkLineLength: boolean;
  checkVerticalLimits: boolean;
  checkCommentedOutCode: boolean;
  checkObviousComments: boolean;
}

/** Default thresholds and check toggles for `no-ai-obvious-comments`. */
export const DEFAULT_OBVIOUS_COMMENTS_OPTIONS: Required<
  Omit<NoAiObviousCommentsOptions, 'ignorePattern'>
> = {
  maxLineLength: 80,
  maxDensity: 20,
  maxSmallFileDensity: 30,
  smallFileLineThreshold: 50,
  maxDocstringLines: 10,
  maxInlineLines: 3,
  ignoreUrls: true,
  checkDensity: true,
  checkLineLength: true,
  checkVerticalLimits: true,
  checkCommentedOutCode: true,
  checkObviousComments: true
};

/** JSON Schema validating `no-ai-obvious-comments` rule configuration. */
export const OBVIOUS_COMMENTS_SCHEMA: JSONSchema4[] = [
  {
    type: 'object',
    properties: {
      maxLineLength: { type: 'number', minimum: 1 },
      maxDensity: { type: 'number', minimum: 0, maximum: 100 },
      maxSmallFileDensity: { type: 'number', minimum: 0, maximum: 100 },
      smallFileLineThreshold: { type: 'number', minimum: 1 },
      maxDocstringLines: { type: 'number', minimum: 1 },
      maxInlineLines: { type: 'number', minimum: 1 },
      ignoreUrls: { type: 'boolean' },
      ignorePattern: { type: 'string', minLength: 1 },
      checkDensity: { type: 'boolean' },
      checkLineLength: { type: 'boolean' },
      checkVerticalLimits: { type: 'boolean' },
      checkCommentedOutCode: { type: 'boolean' },
      checkObviousComments: { type: 'boolean' }
    },
    additionalProperties: false
  }
];

const compileIgnorePattern = (pattern: string | undefined): RegExp | undefined => {
  if (pattern === undefined) {
    return undefined;
  }

  try {
    return new RegExp(pattern);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid ignorePattern "${pattern}": ${reason}`);
  }
};

/** Merges user options with defaults and compiles any `ignorePattern`. */
export const resolveObviousCommentsOptions = (
  rawOption: NoAiObviousCommentsOptions | undefined
): ResolvedObviousCommentsOptions => {
  const merged = { ...DEFAULT_OBVIOUS_COMMENTS_OPTIONS, ...(rawOption ?? {}) };
  return {
    ...merged,
    ignorePattern: compileIgnorePattern(rawOption?.ignorePattern)
  };
};
