import { TSESLint } from '@typescript-eslint/utils';

export const TYPESCRIPT_FILE_GLOBS: readonly string[] = ['**/*.{ts,tsx,mts,cts}'];

export const RECOMMENDED_RULES = {
  'ai-guardrails/max-file-lines': 'warn',
  'ai-guardrails/max-function-lines': 'warn',
  'ai-guardrails/no-orphan-todos': 'error',
  'ai-guardrails/no-ai-obvious-comments': 'warn'
} as const;

const recommendedConfig: TSESLint.Linter.Config = {
  plugins: ['ai-guardrails'],
  overrides: [
    {
      files: [...TYPESCRIPT_FILE_GLOBS],
      parser: '@typescript-eslint/parser',
      rules: { ...RECOMMENDED_RULES }
    }
  ]
};

export default recommendedConfig;
