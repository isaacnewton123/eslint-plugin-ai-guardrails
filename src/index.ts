import { TSESLint } from '@typescript-eslint/utils';
import recommended, {
  RECOMMENDED_RULES,
  TYPESCRIPT_FILE_GLOBS
} from './configs/recommended';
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

/** Legacy ESLint v8 configs (extends: "plugin:ai-guardrails/recommended"). */
export const configs = {
  recommended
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

const buildRecommendedFlatConfig = (pluginRef: TSESLint.Linter.Plugin) => ({
  name: 'ai-guardrails/recommended',
  files: [...TYPESCRIPT_FILE_GLOBS],
  plugins: {
    'ai-guardrails': pluginRef
  },
  languageOptions: {
    parser: loadParser()
  },
  rules: { ...RECOMMENDED_RULES }
});

type RecommendedFlatConfig = ReturnType<typeof buildRecommendedFlatConfig>;

/**
 * Build the flat-config container with a lazy cached getter for `recommended`.
 * The parser is resolved on first access to `flatConfigs.recommended` so that
 * importing the plugin does not eagerly load `@typescript-eslint/parser` and
 * never crashes when the optional peer dependency is absent.
 */
const buildFlatConfigs = (pluginRef: TSESLint.Linter.Plugin) => {
  let cachedRecommended: RecommendedFlatConfig | undefined;

  return {
    get recommended(): RecommendedFlatConfig {
      if (!cachedRecommended) {
        cachedRecommended = buildRecommendedFlatConfig(pluginRef);
      }
      return cachedRecommended;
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
