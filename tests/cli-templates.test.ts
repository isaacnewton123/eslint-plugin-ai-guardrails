import { TPLS } from '../src/cli/templates';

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
  it('shares the exact React/TypeScript ESLint flat config between Vite and Next.js', () => {
    expect(TPLS.vite.eslintConfigJs).toBe(TPLS.nextjs.eslintConfigMjs);
    expect(TPLS.vite.eslintConfigJs).toContain('aiGuardrails.flatConfigs.recommended');
    expect(TPLS.vite.eslintConfigJs).toContain("react-refresh/only-export-components");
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
      'tsconfigJson',
    ]);
    expect(Object.keys(TPLS.nextjs)).toEqual(['eslintConfigMjs', 'packageScripts']);
    expect(Object.keys(TPLS.elysia)).toEqual(['eslintConfigMjs', 'packageScripts']);
    expect(Object.keys(TPLS.generic)).toEqual(['eslintConfigAppend']);
  });
});
