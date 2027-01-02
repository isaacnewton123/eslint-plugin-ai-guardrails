import type { PresetName } from '../configs/presets';
import {
  type ConfigSyntax,
  ELYSIA_TS_ESLINT_CONFIG,
  type EslintConfigTemplateOptions,
  getEslintManualSnippet,
  NEXTJS_TS_ESLINT_CONFIG,
  renderFrameworkEslintConfig,
  VITE_TS_ESLINT_CONFIG
} from './templates-eslint';
import type { PackageManager } from './utils';

/** Re-exported ESLint flat config template helpers and types. */
export {
  type ConfigSyntax,
  type EslintConfigTemplateOptions,
  getEslintManualSnippet,
  renderFrameworkEslintConfig
};

/** Supported project frameworks with tailored ESLint and script templates. */
export type Framework = 'vite' | 'nextjs' | 'elysia' | 'generic';

/** All supported framework identifiers for CLI validation. */
export const VALID_FRAMEWORKS: readonly Framework[] = ['vite', 'nextjs', 'elysia', 'generic'];

const runScript = (pm: PackageManager, script: string): string => {
  if (pm === 'yarn') return `yarn ${script}`;
  return `${pm} run ${script}`;
};

/** Builds guardrail-only package.json scripts (`lint` and `typecheck`). */
export const getFrameworkScripts = (
  framework?: Framework,
  pm?: PackageManager
): Record<string, string> => {
  void framework;
  void pm;
  return {
    lint: 'eslint . --max-warnings 0',
    typecheck: 'tsc --noEmit'
  };
};

/** Returns an optional build-chaining script hint for a framework, or null. */
export const getFrameworkBuildHint = (
  framework: Framework,
  pm: PackageManager = 'npm'
): string | null => {
  const lintRun = runScript(pm, 'lint');
  const typecheckRun = runScript(pm, 'typecheck');
  if (framework === 'vite') {
    return `"build": "${typecheckRun} && ${lintRun} && vite build"`;
  }
  if (framework === 'nextjs') {
    return `"build": "${lintRun} && ${typecheckRun} && next build"`;
  }
  if (framework === 'elysia') {
    return `"build": "${lintRun} && ${typecheckRun}"`;
  }
  return null;
};

const VITE_TSCONFIG_BUNDLER_OPTIONS = {
  skipLibCheck: true,
  moduleResolution: 'bundler',
  allowImportingTsExtensions: true,
  verbatimModuleSyntax: true,
  moduleDetection: 'force',
  noEmit: true
} as const;

const VITE_TSCONFIG_STRICT_OPTIONS = {
  noUnusedLocals: true,
  noUnusedParameters: true,
  erasableSyntaxOnly: true,
  noFallthroughCasesInSwitch: true,
  composite: true
} as const;

const createViteCompilerOptions = (options: {
  tsBuildInfoFile: string;
  lib: string[];
  types: string[];
  jsx?: string;
}) => ({
  tsBuildInfoFile: options.tsBuildInfoFile,
  target: 'es2023',
  lib: [...options.lib],
  module: 'esnext',
  types: [...options.types],
  ...VITE_TSCONFIG_BUNDLER_OPTIONS,
  ...(options.jsx ? { jsx: options.jsx } : {}),
  ...VITE_TSCONFIG_STRICT_OPTIONS
});

/** Framework-specific ESLint and tsconfig templates for CLI init. */
export const TPLS = {
  vite: {
    viteConfigTs: `import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import checker from 'vite-plugin-checker'

export default defineConfig({
  plugins: [
    react(),
    checker({
      typescript: {
        tsconfigPath: './tsconfig.app.json',
      },
      eslint: {
        lintCommand: 'eslint "./src/**/*.{ts,tsx}" --max-warnings 0',
        useFlatConfig: true,
      }
    }),
  ],
})
`,
    eslintConfigJs: VITE_TS_ESLINT_CONFIG,
    tsconfigAppJson: {
      compilerOptions: createViteCompilerOptions({
        tsBuildInfoFile: './node_modules/.tmp/tsconfig.app.tsbuildinfo',
        lib: ['ES2023', 'DOM'],
        types: ['vite/client'],
        jsx: 'react-jsx'
      }),
      include: ['src']
    },
    tsconfigNodeJson: {
      compilerOptions: createViteCompilerOptions({
        tsBuildInfoFile: './node_modules/.tmp/tsconfig.node.tsbuildinfo',
        lib: ['ES2023'],
        types: ['node']
      }),
      include: ['vite.config.ts']
    },
    tsconfigJson: `

{
  "files": [],
  "references": [
    {
      "path": "./tsconfig.app.json"
    },
    {
      "path": "./tsconfig.node.json"
    }
  ],
}
`
  },
  nextjs: {
    eslintConfigMjs: NEXTJS_TS_ESLINT_CONFIG
  },
  elysia: {
    eslintConfigMjs: ELYSIA_TS_ESLINT_CONFIG
  },
  generic: {
    eslintConfigSnippet: getEslintManualSnippet('eslint.config.mjs', 'recommended', true)
  }
};

/** Returns the framework ESLint flat config template for a preset. */
export const getFrameworkEslintConfig = (
  framework: Framework,
  preset: PresetName = 'recommended',
  options: Omit<EslintConfigTemplateOptions, 'preset'> = {}
): string => renderFrameworkEslintConfig(framework, { ...options, preset });

/** Returns the manual generic ESLint flat config snippet for a preset. */
export const getGenericEslintSnippet = (preset: PresetName = 'recommended'): string =>
  getEslintManualSnippet('eslint.config.mjs', preset, true);
