import type { TSESLint } from '@typescript-eslint/utils';

/**
 * Structural shape bridging ESLint v8 getSourceCode() and v9/v10 sourceCode.
 */
export interface RuleContextWithSourceCode {
  sourceCode?: TSESLint.SourceCode;
  getSourceCode(): TSESLint.SourceCode;
}

/** Returns SourceCode across ESLint v8, v9, and v10 rule contexts. */
export const resolveSourceCode = (context: RuleContextWithSourceCode): TSESLint.SourceCode =>
  context.sourceCode ?? context.getSourceCode();
