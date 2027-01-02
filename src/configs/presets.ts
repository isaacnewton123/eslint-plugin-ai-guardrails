import type { Linter } from 'eslint';

/** Glob patterns matching TypeScript source files targeted by presets. */
export const TYPESCRIPT_FILE_GLOBS: readonly string[] = ['**/*.{ts,tsx,mts,cts}'];

/** Relaxed preset with higher line limits and warn severities. */
export const RELAXED_RULES = {
  'ai-guardrails/max-file-lines': ['warn', { max: 500 }],
  'ai-guardrails/max-function-lines': ['warn', { max: 80 }],
  'ai-guardrails/no-orphan-todos': 'warn',
  'ai-guardrails/no-ai-obvious-comments': 'warn'
} satisfies Linter.RulesRecord;

/** Default severity levels for all rules in the recommended preset. */
export const RECOMMENDED_RULES = {
  'ai-guardrails/max-file-lines': 'warn',
  'ai-guardrails/max-function-lines': 'warn',
  'ai-guardrails/no-orphan-todos': 'error',
  'ai-guardrails/no-ai-obvious-comments': 'warn'
} satisfies Linter.RulesRecord;

/** Strict preset enforcing tighter limits, dated TODOs, and error levels. */
export const STRICT_RULES = {
  'ai-guardrails/max-file-lines': ['error', { max: 200 }],
  'ai-guardrails/max-function-lines': ['error', { max: 30 }],
  'ai-guardrails/no-orphan-todos': ['error', { requireReference: true, requireDate: true }],
  'ai-guardrails/no-ai-obvious-comments': 'error'
} satisfies Linter.RulesRecord;

/** Supported preset names selectable via CLI and config exports. */
export const VALID_PRESETS = ['relaxed', 'recommended', 'strict'] as const;
/** Union of supported ai-guardrails preset names. */
export type PresetName = (typeof VALID_PRESETS)[number];

/** Lookup map from preset name to its ESLint rule definitions. */
export const PRESET_RULES: Record<PresetName, Linter.RulesRecord> = {
  relaxed: RELAXED_RULES,
  recommended: RECOMMENDED_RULES,
  strict: STRICT_RULES
};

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

/** Deep-clones a preset rules record so consumers cannot mutate defaults. */
export const cloneRules = (rules: Linter.RulesRecord): Linter.RulesRecord => {
  const cloned: Linter.RulesRecord = {};
  for (const [ruleName, ruleEntry] of Object.entries(rules)) {
    cloned[ruleName] = cloneValue(ruleEntry) as Linter.RuleEntry;
  }
  return cloned;
};

/** Builds an ESLint v8 legacy config object targeting TypeScript files. */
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
