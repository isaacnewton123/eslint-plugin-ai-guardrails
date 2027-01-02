import type { TSESLint } from '@typescript-eslint/utils';

/** Structural shape bridging ESLint v8 getSourceCode() and v9 sourceCode. */
export interface RuleContextWithSourceCode {
  sourceCode?: TSESLint.SourceCode;
  getSourceCode(): TSESLint.SourceCode;
}

/** Returns SourceCode across both ESLint v8 and v9 rule contexts. */
export const resolveSourceCode = (
  context: RuleContextWithSourceCode
): TSESLint.SourceCode => context.sourceCode ?? context.getSourceCode();
