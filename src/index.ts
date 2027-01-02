import type { ESLint, Linter, Rule } from 'eslint';
import {
  RECOMMENDED_RULES,
  RELAXED_RULES,
  STRICT_RULES,
  TYPESCRIPT_FILE_GLOBS,
  cloneRules,
  createLegacyConfig
} from './configs/presets';
import recommended from './configs/recommended';
import maxFileLines from './rules/max-file-lines';
import maxFunctionLines from './rules/max-function-lines';
import noOrphanTodos from './rules/no-orphan-todos';
import noAiObviousComments from './rules/no-ai-obvious-comments';

type GuardrailsRuleModule = Rule.RuleModule & {
  meta: NonNullable<Rule.RuleModule['meta']>;
};

/** All ESLint rule modules provided by eslint-plugin-ai-guardrails. */
export const rules: {
  'max-file-lines': GuardrailsRuleModule;
  'max-function-lines': GuardrailsRuleModule;
  'no-orphan-todos': GuardrailsRuleModule;
  'no-ai-obvious-comments': GuardrailsRuleModule;
} = {
  'max-file-lines': maxFileLines as unknown as GuardrailsRuleModule,
  'max-function-lines': maxFunctionLines as unknown as GuardrailsRuleModule,
  'no-orphan-todos': noOrphanTodos as unknown as GuardrailsRuleModule,
  'no-ai-obvious-comments': noAiObviousComments as unknown as GuardrailsRuleModule
};

/** Legacy ESLint v8 configs (relaxed, recommended, strict). */
export const configs: {
  relaxed: Linter.LegacyConfig;
  recommended: Linter.LegacyConfig;
  strict: Linter.LegacyConfig;
} = {
  relaxed: createLegacyConfig(RELAXED_RULES),
  recommended,
  strict: createLegacyConfig(STRICT_RULES)
};

/**
 * Lazily resolve @typescript-eslint/parser to avoid hard crashes when the
 * peer dependency is not yet installed (e.g. during `init`).
 */
const loadParser = (): Linter.Parser | undefined => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@typescript-eslint/parser') as Linter.Parser;
  } catch {
    return undefined;
  }
};

const buildFlatConfig = (
  name: string,
  presetRules: Linter.RulesRecord,
  pluginRef: ESLint.Plugin,
  parser: Linter.Parser | undefined
): Linter.Config => {
  const config: Linter.Config = {
    name,
    files: [...TYPESCRIPT_FILE_GLOBS],
    plugins: {
      'ai-guardrails': pluginRef
    },
    rules: cloneRules(presetRules)
  };
  if (parser) {
    config.languageOptions = { parser };
  }
  return config;
};

type GuardrailsFlatConfig = Linter.Config;

/**
 * Build flat-config presets with lazy cached getters so importing the plugin
 * does not eagerly load `@typescript-eslint/parser`.
 */
const buildFlatConfigs = (pluginRef: ESLint.Plugin) => {
  let parserResolved = false;
  let cachedParser: Linter.Parser | undefined;
  let cachedRelaxed: GuardrailsFlatConfig | undefined;
  let cachedRecommended: GuardrailsFlatConfig | undefined;
  let cachedStrict: GuardrailsFlatConfig | undefined;

  const getParser = (): Linter.Parser | undefined => {
    if (!parserResolved) {
      parserResolved = true;
      cachedParser = loadParser();
    }
    return cachedParser;
  };

  return {
    get relaxed(): GuardrailsFlatConfig {
      if (!cachedRelaxed) {
        cachedRelaxed = buildFlatConfig(
          'ai-guardrails/relaxed',
          RELAXED_RULES,
          pluginRef,
          getParser()
        );
      }
      return cachedRelaxed;
    },
    get recommended(): GuardrailsFlatConfig {
      if (!cachedRecommended) {
        cachedRecommended = buildFlatConfig(
          'ai-guardrails/recommended',
          RECOMMENDED_RULES,
          pluginRef,
          getParser()
        );
      }
      return cachedRecommended;
    },
    get strict(): GuardrailsFlatConfig {
      if (!cachedStrict) {
        cachedStrict = buildFlatConfig(
          'ai-guardrails/strict',
          STRICT_RULES,
          pluginRef,
          getParser()
        );
      }
      return cachedStrict;
    }
  };
};

type PluginWithMeta = ESLint.Plugin & {
  meta: { name: string; version: string };
  rules: typeof rules;
  configs: typeof configs;
  flatConfigs: ReturnType<typeof buildFlatConfigs>;
};

type PluginBase = Omit<PluginWithMeta, 'flatConfigs'>;

const pluginBase: PluginBase = {
  meta: {
    name: 'eslint-plugin-ai-guardrails',
    version: '1.5.0'
  },
  rules,
  configs
};

const plugin: PluginWithMeta = Object.assign(pluginBase, {
  flatConfigs: buildFlatConfigs(pluginBase)
});

/**
 * ESLint plugin for v8 legacy and v9 flat configs with lazy parser loading.
 */
export default plugin;

/** ESLint v9 flat configs with lazy `@typescript-eslint/parser` loading. */
export const flatConfigs = plugin.flatConfigs;
