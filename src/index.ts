import { TSESLint } from '@typescript-eslint/utils';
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

/** All ESLint rule modules provided by eslint-plugin-ai-guardrails. */
export const rules = {
  'max-file-lines': maxFileLines,
  'max-function-lines': maxFunctionLines,
  'no-orphan-todos': noOrphanTodos,
  'no-ai-obvious-comments': noAiObviousComments
};

/** Legacy ESLint v8 configs (relaxed, recommended, strict). */
export const configs = {
  relaxed: createLegacyConfig(RELAXED_RULES),
  recommended,
  strict: createLegacyConfig(STRICT_RULES)
};

/**
 * Lazily resolve @typescript-eslint/parser to avoid hard crashes when the
 * peer dependency is not yet installed (e.g. during `init`).
 */
const loadParser = (): TSESLint.Linter.ParserModule | undefined => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@typescript-eslint/parser') as TSESLint.Linter.ParserModule;
  } catch {
    return undefined;
  }
};

const buildFlatConfig = (
  name: string,
  presetRules: TSESLint.Linter.RulesRecord,
  pluginRef: TSESLint.Linter.Plugin,
  parser: TSESLint.Linter.ParserModule | undefined
) => ({
  name,
  files: [...TYPESCRIPT_FILE_GLOBS],
  plugins: {
    'ai-guardrails': pluginRef
  },
  languageOptions: {
    parser
  },
  rules: cloneRules(presetRules)
});

type GuardrailsFlatConfig = ReturnType<typeof buildFlatConfig>;

/**
 * Build flat-config presets with lazy cached getters so importing the plugin
 * does not eagerly load `@typescript-eslint/parser`.
 */
const buildFlatConfigs = (pluginRef: TSESLint.Linter.Plugin) => {
  let parserResolved = false;
  let cachedParser: TSESLint.Linter.ParserModule | undefined;
  let cachedRelaxed: GuardrailsFlatConfig | undefined;
  let cachedRecommended: GuardrailsFlatConfig | undefined;
  let cachedStrict: GuardrailsFlatConfig | undefined;

  const getParser = (): TSESLint.Linter.ParserModule | undefined => {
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

type PluginWithMeta = TSESLint.Linter.Plugin & {
  meta: { name: string; version: string };
  flatConfigs: ReturnType<typeof buildFlatConfigs>;
};

type PluginBase = Omit<PluginWithMeta, 'flatConfigs'>;

const pluginBase: PluginBase = {
  meta: {
    name: 'eslint-plugin-ai-guardrails',
    version: '1.4.0'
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
