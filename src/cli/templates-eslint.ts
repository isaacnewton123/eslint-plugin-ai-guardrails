import type { PresetName } from '../configs/presets';
import type { Framework } from './templates';

/** Supported output syntax modes for generated ESLint flat configs. */
export type ConfigSyntax = 'esm' | 'cjs' | 'ts';

const applyPreset = (template: string, preset: PresetName): string =>
  template.replace(/aiGuardrails\.flatConfigs\.recommended/g, `aiGuardrails.flatConfigs.${preset}`);

const buildViteEsmConfig = (hasReact: boolean, hasSplitTsConfig: boolean): string => {
  const reactImports = hasReact
    ? `import reactHooks from 'eslint-plugin-react-hooks'\nimport reactRefresh from 'eslint-plugin-react-refresh'\n`
    : '';
  const reactPlugins = hasReact
    ? `    plugins: {\n      'react-hooks': reactHooks,\n      'react-refresh': reactRefresh,\n    },\n`
    : '';
  const reactRules = hasReact
    ? `    rules: {\n      ...reactHooks.configs.recommended.rules,\n      'react-refresh/only-export-components': [\n        'warn',\n        { allowConstantExport: true },\n      ],\n    },\n`
    : '';
  const projects = hasSplitTsConfig
    ? `['./tsconfig.app.json', './tsconfig.node.json']`
    : `['./tsconfig.json']`;

  return `import path from 'node:path'
import { fileURLToPath } from 'node:url'
import js from '@eslint/js'
import globals from 'globals'
${reactImports}import tseslint from 'typescript-eslint'
import aiGuardrails from 'eslint-plugin-ai-guardrails'

export default [
  { ignores: ['dist', 'build', 'coverage', 'node_modules'] },

  js.configs.recommended,
  ...tseslint.configs.recommended,

  aiGuardrails.flatConfigs.recommended,

  {
    files: ['**/*.{ts,tsx}'],
${reactPlugins}    languageOptions: {
      globals: {
        ...globals.browser,
      },
      parserOptions: {
        project: ${projects},
        tsconfigRootDir: path.dirname(fileURLToPath(import.meta.url)),
      },
    },
${reactRules}  },
]
`;
};

const buildViteCjsConfig = (hasReact: boolean, hasSplitTsConfig: boolean): string => {
  const reactRequires = hasReact
    ? `const reactHooks = require('eslint-plugin-react-hooks')\nconst reactRefresh = require('eslint-plugin-react-refresh')\n`
    : '';
  const reactPlugins = hasReact
    ? `    plugins: {\n      'react-hooks': reactHooks,\n      'react-refresh': reactRefresh,\n    },\n`
    : '';
  const reactRules = hasReact
    ? `    rules: {\n      ...reactHooks.configs.recommended.rules,\n      'react-refresh/only-export-components': [\n        'warn',\n        { allowConstantExport: true },\n      ],\n    },\n`
    : '';
  const projects = hasSplitTsConfig
    ? `['./tsconfig.app.json', './tsconfig.node.json']`
    : `['./tsconfig.json']`;

  return `const js = require('@eslint/js')
const globals = require('globals')
${reactRequires}const tseslint = require('typescript-eslint')
const aiGuardrails = require('eslint-plugin-ai-guardrails')

module.exports = [
  { ignores: ['dist', 'build', 'coverage', 'node_modules'] },

  js.configs.recommended,
  ...tseslint.configs.recommended,

  aiGuardrails.flatConfigs.recommended,

  {
    files: ['**/*.{ts,tsx}'],
${reactPlugins}    languageOptions: {
      globals: {
        ...globals.browser,
      },
      parserOptions: {
        project: ${projects},
        tsconfigRootDir: __dirname,
      },
    },
${reactRules}  },
]
`;
};

const NEXTJS_ESM_CONFIG = `import path from 'node:path'
import { fileURLToPath } from 'node:url'
import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'
import aiGuardrails from 'eslint-plugin-ai-guardrails'

export default [
  { ignores: ['.next', 'out', 'dist', 'build', 'coverage', 'node_modules'] },

  js.configs.recommended,
  ...tseslint.configs.recommended,

  aiGuardrails.flatConfigs.recommended,

  {
    files: ['**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
    },
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
      parserOptions: {
        project: ['./tsconfig.json'],
        tsconfigRootDir: path.dirname(fileURLToPath(import.meta.url)),
      },
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
    },
  },
]
`;

const NEXTJS_CJS_CONFIG = `const js = require('@eslint/js')
const globals = require('globals')
const reactHooks = require('eslint-plugin-react-hooks')
const tseslint = require('typescript-eslint')
const aiGuardrails = require('eslint-plugin-ai-guardrails')

module.exports = [
  { ignores: ['.next', 'out', 'dist', 'build', 'coverage', 'node_modules'] },

  js.configs.recommended,
  ...tseslint.configs.recommended,

  aiGuardrails.flatConfigs.recommended,

  {
    files: ['**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
    },
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
      parserOptions: {
        project: ['./tsconfig.json'],
        tsconfigRootDir: __dirname,
      },
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
    },
  },
]
`;

const ELYSIA_ESM_CONFIG = `import tseslint from 'typescript-eslint'
import aiGuardrails from 'eslint-plugin-ai-guardrails'

export default [
  { ignores: ['dist', 'build', 'coverage', 'node_modules'] },
  ...tseslint.configs.recommended,
  aiGuardrails.flatConfigs.recommended,
]
`;

const ELYSIA_CJS_CONFIG = `const tseslint = require('typescript-eslint')
const aiGuardrails = require('eslint-plugin-ai-guardrails')

module.exports = [
  { ignores: ['dist', 'build', 'coverage', 'node_modules'] },
  ...tseslint.configs.recommended,
  aiGuardrails.flatConfigs.recommended,
]
`;

const wrapAsTypedTsConfig = (esmConfig: string): string =>
  `import type { Linter } from 'eslint'\n${esmConfig.replace(
    'export default [',
    'const config: Linter.Config[] = ['
  )}\nexport default config\n`;

/** Portable plain-array Vite React ESM ESLint config template. */
export const VITE_TS_ESLINT_CONFIG = buildViteEsmConfig(true, true);

/** Portable plain-array Next.js ESM ESLint config template. */
export const NEXTJS_TS_ESLINT_CONFIG = NEXTJS_ESM_CONFIG;

/** Portable plain-array Elysia/Generic ESM ESLint config template. */
export const ELYSIA_TS_ESLINT_CONFIG = ELYSIA_ESM_CONFIG;

/** Options for rendering a framework ESLint flat config template. */
export type EslintConfigTemplateOptions = {
  preset?: PresetName;
  syntax?: ConfigSyntax;
  hasReact?: boolean;
  hasSplitTsConfig?: boolean;
};

/** Renders a portable plain-array ESLint flat config for any framework. */
export const renderFrameworkEslintConfig = (
  framework: Framework,
  options: EslintConfigTemplateOptions = {}
): string => {
  const preset = options.preset ?? 'recommended';
  const syntax = options.syntax ?? 'esm';
  const hasReact = options.hasReact ?? true;
  const hasSplitTsConfig = options.hasSplitTsConfig ?? hasReact;

  if (syntax === 'cjs') {
    if (framework === 'vite') {
      return applyPreset(buildViteCjsConfig(hasReact, hasSplitTsConfig), preset);
    }
    if (framework === 'nextjs') {
      return applyPreset(NEXTJS_CJS_CONFIG, preset);
    }
    return applyPreset(ELYSIA_CJS_CONFIG, preset);
  }

  let esmTemplate: string;
  if (framework === 'vite') {
    esmTemplate = buildViteEsmConfig(hasReact, hasSplitTsConfig);
  } else if (framework === 'nextjs') {
    esmTemplate = NEXTJS_ESM_CONFIG;
  } else {
    esmTemplate = ELYSIA_ESM_CONFIG;
  }

  const base = syntax === 'ts' ? wrapAsTypedTsConfig(esmTemplate) : esmTemplate;
  return applyPreset(base, preset);
};

/** Returns a format-matched manual integration snippet for an ESLint config. */
export const getEslintManualSnippet = (
  targetPath: string,
  preset: PresetName = 'recommended',
  isEsm: boolean = true
): string => {
  const isCjs =
    targetPath.endsWith('.cjs') ||
    targetPath.endsWith('.cts') ||
    (targetPath.endsWith('.js') && !isEsm);
  const isTs = targetPath.endsWith('.ts') || targetPath.endsWith('.mts');

  if (isCjs) {
    return applyPreset(
      `// Add this require at the top of your ESLint flat config:
const aiGuardrails = require('eslint-plugin-ai-guardrails');

// Then include aiGuardrails.flatConfigs.recommended in your exported array:
module.exports = [
  // ...your existing config entries,
  aiGuardrails.flatConfigs.recommended,
];
`,
      preset
    );
  }

  if (isTs) {
    return applyPreset(
      `// Add this import at the top of your TypeScript ESLint flat config:
import type { Linter } from 'eslint';
import aiGuardrails from 'eslint-plugin-ai-guardrails';

// Then include aiGuardrails.flatConfigs.recommended in your exported array:
const config: Linter.Config[] = [
  // ...your existing config entries,
  aiGuardrails.flatConfigs.recommended,
];

export default config;
`,
      preset
    );
  }

  return applyPreset(
    `// Add this import at the top of your ESLint flat config:
import aiGuardrails from 'eslint-plugin-ai-guardrails';

// Then include aiGuardrails.flatConfigs.recommended in your exported array:
export default [
  // ...your existing config entries,
  aiGuardrails.flatConfigs.recommended,
];
`,
    preset
  );
};
