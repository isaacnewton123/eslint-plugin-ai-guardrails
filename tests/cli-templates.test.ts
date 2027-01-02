import {
  getEslintManualSnippet,
  getFrameworkBuildHint,
  getFrameworkEslintConfig,
  getFrameworkScripts,
  TPLS
} from '../src/cli/templates';
import type { PackageManager } from '../src/cli/utils';

const EXPECTED_VITE_TSCONFIG_APP_JSON = `{
  "compilerOptions": {
    "tsBuildInfoFile": "./node_modules/.tmp/tsconfig.app.tsbuildinfo",
    "target": "es2023",
    "lib": [
      "ES2023",
      "DOM"
    ],
    "module": "esnext",
    "types": [
      "vite/client"
    ],
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "moduleDetection": "force",
    "noEmit": true,
    "jsx": "react-jsx",
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "erasableSyntaxOnly": true,
    "noFallthroughCasesInSwitch": true,
    "composite": true
  },
  "include": [
    "src"
  ]
}`;

const EXPECTED_VITE_TSCONFIG_NODE_JSON = `{
  "compilerOptions": {
    "tsBuildInfoFile": "./node_modules/.tmp/tsconfig.node.tsbuildinfo",
    "target": "es2023",
    "lib": [
      "ES2023"
    ],
    "module": "esnext",
    "types": [
      "node"
    ],
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "moduleDetection": "force",
    "noEmit": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "erasableSyntaxOnly": true,
    "noFallthroughCasesInSwitch": true,
    "composite": true
  },
  "include": [
    "vite.config.ts"
  ]
}`;

describe('CLI templates', () => {
  it('provides distinct portable plain-array ESLint flat configs without eslint/config imports', () => {
    expect(TPLS.vite.eslintConfigJs).not.toBe(TPLS.nextjs.eslintConfigMjs);

    expect(TPLS.vite.eslintConfigJs).toContain('aiGuardrails.flatConfigs.recommended');
    expect(TPLS.vite.eslintConfigJs).toContain("import js from '@eslint/js'");
    expect(TPLS.vite.eslintConfigJs).toContain("import path from 'node:path'");
    expect(TPLS.vite.eslintConfigJs).toContain("import { fileURLToPath } from 'node:url'");
    expect(TPLS.vite.eslintConfigJs).toContain(
      'tsconfigRootDir: path.dirname(fileURLToPath(import.meta.url))'
    );
    expect(TPLS.vite.eslintConfigJs).not.toContain('import.meta.dirname');
    expect(TPLS.vite.eslintConfigJs).not.toContain('eslint/config');
    expect(TPLS.vite.eslintConfigJs).toContain(
      "{ ignores: ['dist', 'build', 'coverage', 'node_modules'] }"
    );
    expect(TPLS.vite.eslintConfigJs).toContain('react-refresh/only-export-components');
    expect(TPLS.vite.eslintConfigJs).toContain('./tsconfig.app.json');
    expect(TPLS.vite.eslintConfigJs).toContain('./tsconfig.node.json');

    expect(TPLS.nextjs.eslintConfigMjs).toContain('aiGuardrails.flatConfigs.recommended');
    expect(TPLS.nextjs.eslintConfigMjs).toContain("import js from '@eslint/js'");
    expect(TPLS.nextjs.eslintConfigMjs).toContain("import path from 'node:path'");
    expect(TPLS.nextjs.eslintConfigMjs).toContain("import { fileURLToPath } from 'node:url'");
    expect(TPLS.nextjs.eslintConfigMjs).toContain(
      'tsconfigRootDir: path.dirname(fileURLToPath(import.meta.url))'
    );
    expect(TPLS.nextjs.eslintConfigMjs).not.toContain('import.meta.dirname');
    expect(TPLS.nextjs.eslintConfigMjs).not.toContain('eslint/config');
    expect(TPLS.nextjs.eslintConfigMjs).toContain(
      "{ ignores: ['.next', 'out', 'dist', 'build', 'coverage', 'node_modules'] }"
    );
    expect(TPLS.nextjs.eslintConfigMjs).toContain("project: ['./tsconfig.json']");
    expect(TPLS.nextjs.eslintConfigMjs).not.toContain('./tsconfig.app.json');
    expect(TPLS.nextjs.eslintConfigMjs).not.toContain('./tsconfig.node.json');
    expect(TPLS.nextjs.eslintConfigMjs).not.toContain('react-refresh');
  });

  it('serializes Vite tsconfig.app.json and tsconfig.node.json with exact key order', () => {
    expect(JSON.stringify(TPLS.vite.tsconfigAppJson, null, 2)).toBe(
      EXPECTED_VITE_TSCONFIG_APP_JSON
    );
    expect(JSON.stringify(TPLS.vite.tsconfigNodeJson, null, 2)).toBe(
      EXPECTED_VITE_TSCONFIG_NODE_JSON
    );
  });

  it('does not share mutable array references between Vite tsconfigs', () => {
    expect(TPLS.vite.tsconfigAppJson.compilerOptions.lib).not.toBe(
      TPLS.vite.tsconfigNodeJson.compilerOptions.lib
    );
    expect(TPLS.vite.tsconfigAppJson.compilerOptions.types).not.toBe(
      TPLS.vite.tsconfigNodeJson.compilerOptions.types
    );
  });

  it('preserves trimmed exported TPLS keys without unused packageScripts', () => {
    expect(Object.keys(TPLS)).toEqual(['vite', 'nextjs', 'elysia', 'generic']);
    expect(Object.keys(TPLS.vite)).toEqual([
      'viteConfigTs',
      'eslintConfigJs',
      'tsconfigAppJson',
      'tsconfigNodeJson',
      'tsconfigJson'
    ]);
    expect(Object.keys(TPLS.nextjs)).toEqual(['eslintConfigMjs']);
    expect(Object.keys(TPLS.elysia)).toEqual(['eslintConfigMjs']);
    expect(Object.keys(TPLS.generic)).toEqual(['eslintConfigSnippet']);
  });

  it('returns guardrail-only lint and typecheck scripts across all frameworks', () => {
    expect(TPLS.vite.viteConfigTs).toContain(
      `lintCommand: 'eslint "./src/**/*.{ts,tsx}" --max-warnings 0'`
    );
    expect(TPLS.generic.eslintConfigSnippet).toContain('aiGuardrails.flatConfigs.recommended');

    const managers: PackageManager[] = ['npm', 'pnpm', 'yarn', 'bun'];
    const frameworks = ['vite', 'nextjs', 'elysia', 'generic'] as const;

    for (const pm of managers) {
      for (const fw of frameworks) {
        const scripts = getFrameworkScripts(fw, pm);
        expect(scripts).toEqual({
          lint: 'eslint . --max-warnings 0',
          typecheck: 'tsc --noEmit'
        });
      }
    }
  });

  it('provides optional package-manager-specific build hints and multi-format ESLint templates', () => {
    expect(getFrameworkBuildHint('vite', 'npm')).toBe(
      '"build": "npm run typecheck && npm run lint && vite build"'
    );
    expect(getFrameworkBuildHint('nextjs', 'yarn')).toBe(
      '"build": "yarn lint && yarn typecheck && next build"'
    );
    expect(getFrameworkBuildHint('elysia', 'bun')).toBe(
      '"build": "bun run lint && bun run typecheck"'
    );
    expect(getFrameworkBuildHint('generic', 'npm')).toBeNull();

    const viteCjsNonReact = getFrameworkEslintConfig('vite', 'strict', {
      syntax: 'cjs',
      hasReact: false,
      hasSplitTsConfig: false
    });
    expect(viteCjsNonReact).toContain('module.exports = [');
    expect(viteCjsNonReact).toContain('tsconfigRootDir: __dirname');
    expect(viteCjsNonReact).not.toContain('import.meta.url');
    expect(viteCjsNonReact).not.toContain('react-hooks');
    expect(viteCjsNonReact).not.toContain('react-refresh');
    expect(viteCjsNonReact).toContain('aiGuardrails.flatConfigs.strict');

    const nextTs = getFrameworkEslintConfig('nextjs', 'recommended', { syntax: 'ts' });
    expect(nextTs).toContain("import type { Linter } from 'eslint'");
    expect(nextTs).toContain('const config: Linter.Config[] = [');
    expect(nextTs).not.toContain('eslint/config');

    expect(getEslintManualSnippet('eslint.config.cjs', 'strict', false)).toContain(
      "const aiGuardrails = require('eslint-plugin-ai-guardrails');"
    );
    expect(getEslintManualSnippet('eslint.config.ts', 'relaxed', true)).toContain(
      "import type { Linter } from 'eslint';"
    );
  });
});
