import { getFrameworkScripts, TPLS } from '../src/cli/templates';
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
  it('provides distinct React/TypeScript ESLint flat configs for Vite and Next.js', () => {
    expect(TPLS.vite.eslintConfigJs).not.toBe(TPLS.nextjs.eslintConfigMjs);

    expect(TPLS.vite.eslintConfigJs).toContain('aiGuardrails.flatConfigs.recommended');
    expect(TPLS.vite.eslintConfigJs).toContain("import js from '@eslint/js'");
    expect(TPLS.vite.eslintConfigJs).toContain("import path from 'node:path'");
    expect(TPLS.vite.eslintConfigJs).toContain("import { fileURLToPath } from 'node:url'");
    expect(TPLS.vite.eslintConfigJs).toContain(
      'tsconfigRootDir: path.dirname(fileURLToPath(import.meta.url))'
    );
    expect(TPLS.vite.eslintConfigJs).not.toContain('import.meta.dirname');
    expect(TPLS.vite.eslintConfigJs).toContain(
      "globalIgnores(['dist', 'build', 'coverage', 'node_modules'])"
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
    expect(TPLS.nextjs.eslintConfigMjs).toContain(
      "globalIgnores(['.next', 'out', 'dist', 'build', 'coverage', 'node_modules'])"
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

  it('preserves all exported TPLS keys', () => {
    expect(Object.keys(TPLS)).toEqual(['vite', 'nextjs', 'elysia', 'generic']);
    expect(Object.keys(TPLS.vite)).toEqual([
      'viteConfigTs',
      'eslintConfigJs',
      'packageScripts',
      'tsconfigAppJson',
      'tsconfigNodeJson',
      'tsconfigJson'
    ]);
    expect(Object.keys(TPLS.nextjs)).toEqual(['eslintConfigMjs', 'packageScripts']);
    expect(Object.keys(TPLS.elysia)).toEqual(['eslintConfigMjs', 'packageScripts']);
    expect(Object.keys(TPLS.generic)).toEqual(['eslintConfigSnippet']);
  });

  it('enforces --max-warnings 0 in Vite lintCommand and all framework lint scripts', () => {
    expect(TPLS.vite.viteConfigTs).toContain(
      `lintCommand: 'eslint "./src/**/*.{ts,tsx}" --max-warnings 0'`
    );
    expect(TPLS.generic.eslintConfigSnippet).toContain('aiGuardrails.flatConfigs.recommended');

    const managers: PackageManager[] = ['npm', 'pnpm', 'yarn', 'bun'];
    const frameworks = ['vite', 'nextjs', 'elysia', 'generic'] as const;

    for (const pm of managers) {
      for (const fw of frameworks) {
        const scripts = getFrameworkScripts(fw, pm);
        expect(scripts.lint).toBe('eslint . --max-warnings 0');
        expect(scripts.typecheck).toBe('tsc --noEmit');

        if (pm !== 'bun') {
          const joined = Object.values(scripts).join('\n');
          expect(joined).not.toContain('bun run');
          expect(joined).not.toContain('bunx');
        }
      }
    }
  });

  it('generates package-manager-specific build and lint:watch scripts', () => {
    expect(getFrameworkScripts('vite', 'npm').build).toBe(
      'npm run typecheck && npm run lint && vite build'
    );
    expect(getFrameworkScripts('vite', 'pnpm').build).toBe(
      'pnpm run typecheck && pnpm run lint && vite build'
    );
    expect(getFrameworkScripts('vite', 'yarn').build).toBe(
      'yarn typecheck && yarn lint && vite build'
    );
    expect(getFrameworkScripts('vite', 'bun').build).toBe(
      'bun run typecheck && bun run lint && vite build'
    );

    expect(getFrameworkScripts('nextjs', 'npm')['lint:watch']).toContain('npx nodemon');
    expect(getFrameworkScripts('nextjs', 'pnpm')['lint:watch']).toContain('pnpm dlx nodemon');
    expect(getFrameworkScripts('nextjs', 'yarn')['lint:watch']).toContain('yarn dlx nodemon');
    expect(getFrameworkScripts('nextjs', 'bun')['lint:watch']).toContain('bunx nodemon');
  });
});
