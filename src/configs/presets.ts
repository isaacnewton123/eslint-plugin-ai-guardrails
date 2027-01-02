import type { Linter } from 'eslint';

export const TYPESCRIPT_FILE_GLOBS: readonly string[] = ['**/*.{ts,tsx,mts,cts}'];

export const RELAXED_RULES = {
  'ai-guardrails/max-file-lines': ['warn', { max: 500 }],
  'ai-guardrails/max-function-lines': ['warn', { max: 80 }],
  'ai-guardrails/no-orphan-todos': 'warn',
  'ai-guardrails/no-ai-obvious-comments': 'warn'
} satisfies Linter.RulesRecord;

export const RECOMMENDED_RULES = {
  'ai-guardrails/max-file-lines': 'warn',
  'ai-guardrails/max-function-lines': 'warn',
  'ai-guardrails/no-orphan-todos': 'error',
  'ai-guardrails/no-ai-obvious-comments': 'warn'
} satisfies Linter.RulesRecord;

export const STRICT_RULES = {
  'ai-guardrails/max-file-lines': ['error', { max: 200 }],
  'ai-guardrails/max-function-lines': ['error', { max: 30 }],
  'ai-guardrails/no-orphan-todos': ['error', { requireReference: true, requireDate: true }],
  'ai-guardrails/no-ai-obvious-comments': 'error'
} satisfies Linter.RulesRecord;

const cloneValue = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(cloneValue);
  }
  if (value !== null && typeof value === 'object') {
    const copy: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      copy[key] = cloneValue(entry);
    }
    return copy;
  }
  return value;
};

export const cloneRules = (rules: Linter.RulesRecord): Linter.RulesRecord => {
  const cloned: Linter.RulesRecord = {};
  for (const [ruleName, ruleEntry] of Object.entries(rules)) {
    cloned[ruleName] = cloneValue(ruleEntry) as Linter.RuleEntry;
  }
  return cloned;
};

export const createLegacyConfig = (rules: Linter.RulesRecord): Linter.LegacyConfig => ({
  plugins: ['ai-guardrails'],
  overrides: [
    {
      files: [...TYPESCRIPT_FILE_GLOBS],
      parser: '@typescript-eslint/parser',
      rules: cloneRules(rules)
    }
  ]
});
