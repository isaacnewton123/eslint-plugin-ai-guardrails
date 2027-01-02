import type { PresetName } from '../configs/presets';
import type { PackageManager } from './utils';

/** Supported project frameworks with tailored ESLint and script templates. */
export type Framework = 'vite' | 'nextjs' | 'elysia' | 'generic';

const runScript = (pm: PackageManager, script: string): string => {
  if (pm === 'yarn') return `yarn ${script}`;
  return `${pm} run ${script}`;
};

const execBin = (pm: PackageManager, command: string): string => {
  if (pm === 'npm') return `npx ${command}`;
  if (pm === 'pnpm') return `pnpm dlx ${command}`;
  if (pm === 'yarn') return `yarn dlx ${command}`;
  return `bunx ${command}`;
};

/** Builds recommended package.json scripts for a framework and package mgr. */
export const getFrameworkScripts = (
  framework: Framework,
  pm: PackageManager = 'npm'
): Record<string, string> => {
  const lintRun = runScript(pm, 'lint');
  const typecheckRun = runScript(pm, 'typecheck');

  if (framework === 'vite') {
    return {
      dev: 'vite',
      build: `${typecheckRun} && ${lintRun} && vite build`,
      lint: 'eslint . --max-warnings 0',
      preview: 'vite preview',
      typecheck: 'tsc --noEmit'
    };
  }

  if (framework === 'nextjs') {
    return {
      dev: 'next dev',
      build: `${lintRun} && ${typecheckRun} && next build`,
      start: 'next start',
      lint: 'eslint . --max-warnings 0',
      'lint:watch': execBin(pm, 'nodemon --exec "eslint . --max-warnings 0" --ext ts,tsx'),
      typecheck: 'tsc --noEmit'
    };
  }

  if (framework === 'elysia') {
    return {
      test: 'echo "Error: no test specified" && exit 1',
      dev: pm === 'bun' ? 'bun run --watch src/index.ts' : 'node --watch src/index.ts',
      lint: 'eslint . --max-warnings 0',
      typecheck: 'tsc --noEmit',
      build: `${lintRun} && ${typecheckRun}`
    };
  }

  return {
    lint: 'eslint . --max-warnings 0',
    typecheck: 'tsc --noEmit'
  };
};

const VITE_TS_ESLINT_CONFIG = `import path from 'node:path'
import { fileURLToPath } from 'node:url'
import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import aiGuardrails from 'eslint-plugin-ai-guardrails'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', 'build', 'coverage', 'node_modules']),

  js.configs.recommended,
  ...tseslint.configs.recommended,

  aiGuardrails.flatConfigs.recommended,

  {
    files: ['**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    languageOptions: {
      globals: {
        ...globals.browser,
      },
      parserOptions: {
        project: ['./tsconfig.app.json', './tsconfig.node.json'],
        tsconfigRootDir: path.dirname(fileURLToPath(import.meta.url)),
      },
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
])
`;

const NEXTJS_TS_ESLINT_CONFIG = `import path from 'node:path'
import { fileURLToPath } from 'node:url'
import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'
import aiGuardrails from 'eslint-plugin-ai-guardrails'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['.next', 'out', 'dist', 'build', 'coverage', 'node_modules']),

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
])
`;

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

/** Framework-specific ESLint, tsconfig, and script templates for CLI init. */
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
    packageScripts: getFrameworkScripts('vite', 'npm'),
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
    eslintConfigMjs: NEXTJS_TS_ESLINT_CONFIG,
    packageScripts: getFrameworkScripts('nextjs', 'npm')
  },
  elysia: {
    eslintConfigMjs: `import tseslint from 'typescript-eslint'
import aiGuardrails from 'eslint-plugin-ai-guardrails'

export default [
  { ignores: ['dist', 'build', 'coverage', 'node_modules'] },
  ...tseslint.configs.recommended,
  aiGuardrails.flatConfigs.recommended
]
`,
    packageScripts: getFrameworkScripts('elysia', 'bun')
  },
  generic: {
    eslintConfigSnippet: `// Add this import at the top of your ESLint flat config:
import aiGuardrails from 'eslint-plugin-ai-guardrails';

// Then include aiGuardrails.flatConfigs.recommended in your exported array:
export default [
  // ...your existing config entries,
  aiGuardrails.flatConfigs.recommended,
];
`
  }
};

const applyPresetToTemplate = (template: string, preset: PresetName): string =>
  template.replace(/aiGuardrails\.flatConfigs\.recommended/g, `aiGuardrails.flatConfigs.${preset}`);

/** Returns the framework ESLint flat config template for a preset. */
export const getFrameworkEslintConfig = (
  framework: Framework,
  preset: PresetName = 'recommended'
): string => {
  if (framework === 'vite') return applyPresetToTemplate(TPLS.vite.eslintConfigJs, preset);
  if (framework === 'nextjs') return applyPresetToTemplate(TPLS.nextjs.eslintConfigMjs, preset);
  return applyPresetToTemplate(TPLS.elysia.eslintConfigMjs, preset);
};

/** Returns the manual generic ESLint flat config snippet for a preset. */
export const getGenericEslintSnippet = (preset: PresetName = 'recommended'): string =>
  applyPresetToTemplate(TPLS.generic.eslintConfigSnippet, preset);
