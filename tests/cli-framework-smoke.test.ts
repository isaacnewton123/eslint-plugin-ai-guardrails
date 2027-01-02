import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '..');
const cliPath = path.join(repoRoot, 'dist', 'cli.js');
const eslintBin = path.join(repoRoot, 'node_modules', 'eslint', 'bin', 'eslint.js');

type EslintJsonMessage = {
  ruleId: string | null;
  severity: number;
  message: string;
  fatal?: boolean;
};

type EslintJsonResult = {
  filePath: string;
  messages: EslintJsonMessage[];
  errorCount: number;
  warningCount: number;
};

const runBuiltCli = (cwd: string, args: string[]) => {
  const spawnArgs = process.platform === 'win32' ? [cliPath, ...args] : args;
  const bin = process.platform === 'win32' ? process.execPath : cliPath;

  return spawnSync(bin, spawnArgs, {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8'
  });
};

const runEslint = (cwd: string, args: string[]) =>
  spawnSync(process.execPath, [eslintBin, ...args], {
    cwd,
    encoding: 'utf8',
    shell: false
  });

const linkPackage = (fixtureNodeModules: string, pkgName: string, targetPath: string) => {
  const linkPath = path.join(fixtureNodeModules, ...pkgName.split('/'));
  fs.mkdirSync(path.dirname(linkPath), { recursive: true });
  fs.symlinkSync(targetPath, linkPath, 'junction');
};

const writeEsmStubPackage = (fixtureNodeModules: string, pkgName: string, indexContent: string) => {
  const pkgDir = path.join(fixtureNodeModules, ...pkgName.split('/'));
  fs.mkdirSync(pkgDir, { recursive: true });
  fs.writeFileSync(
    path.join(pkgDir, 'package.json'),
    JSON.stringify({ name: pkgName, version: '1.0.0', type: 'module', main: 'index.js' }, null, 2),
    'utf8'
  );
  fs.writeFileSync(path.join(pkgDir, 'index.js'), indexContent, 'utf8');
};

const setupFixtureNodeModules = (fixtureDir: string, options: { includeVite: boolean }) => {
  const fixtureNodeModules = path.join(fixtureDir, 'node_modules');
  fs.mkdirSync(fixtureNodeModules, { recursive: true });

  const realPackages = [
    'eslint',
    '@eslint/js',
    'globals',
    '@typescript-eslint/parser',
    '@typescript-eslint/eslint-plugin',
    'typescript',
    '@types/node'
  ];

  for (const pkg of realPackages) {
    linkPackage(fixtureNodeModules, pkg, path.join(repoRoot, 'node_modules', ...pkg.split('/')));
  }
  linkPackage(fixtureNodeModules, 'eslint-plugin-ai-guardrails', repoRoot);

  writeEsmStubPackage(
    fixtureNodeModules,
    'typescript-eslint',
    `import tseslintPlugin from '@typescript-eslint/eslint-plugin';
export default {
  configs: {
    recommended: tseslintPlugin.configs['flat/recommended']
  }
};
`
  );

  writeEsmStubPackage(
    fixtureNodeModules,
    'eslint-plugin-react-hooks',
    `export default {
  rules: {
    'rules-of-hooks': { meta: { type: 'problem', schema: [] }, create: () => ({}) },
    'exhaustive-deps': { meta: { type: 'suggestion', schema: [] }, create: () => ({}) }
  },
  configs: {
    recommended: {
      rules: {
        'react-hooks/rules-of-hooks': 'error',
        'react-hooks/exhaustive-deps': 'warn'
      }
    }
  }
};
`
  );

  if (options.includeVite) {
    writeEsmStubPackage(
      fixtureNodeModules,
      'eslint-plugin-react-refresh',
      `export default {
  rules: {
    'only-export-components': {
      meta: { type: 'suggestion', schema: [{ type: 'object', additionalProperties: true }] },
      create: () => ({})
    }
  }
};
`
    );

    const viteDir = path.join(fixtureNodeModules, 'vite');
    fs.mkdirSync(viteDir, { recursive: true });
    fs.writeFileSync(
      path.join(viteDir, 'package.json'),
      JSON.stringify({ name: 'vite', version: '6.0.0' }, null, 2),
      'utf8'
    );
    fs.writeFileSync(path.join(viteDir, 'client.d.ts'), 'export {};\n', 'utf8');
  }
};

describe('CLI generated framework ESLint config smoke tests', () => {
  let rootDir: string;

  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-guardrails-fw-smoke-'));
  });

  afterEach(() => {
    fs.rmSync(rootDir, { recursive: true, force: true });
  });

  it('lints a generated Vite React project cleanly on valid files and reports ai-guardrails violations on invalid files', () => {
    fs.writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify(
        {
          name: 'vite-smoke-fixture',
          version: '1.0.0',
          private: true,
          type: 'module',
          dependencies: { vite: '^6.0.0', react: '^19.0.0' }
        },
        null,
        2
      ),
      'utf8'
    );
    fs.mkdirSync(path.join(rootDir, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(rootDir, 'src', 'App.tsx'),
      'export function greet(name: string): string {\n  return `Hello, ${name}`;\n}\n',
      'utf8'
    );

    const initRes = runBuiltCli(rootDir, ['init', '--yes', '--skip-install', '--skip-ai-rules']);
    expect(initRes.status).toBe(0);
    expect(fs.existsSync(path.join(rootDir, 'eslint.config.js'))).toBe(true);
    expect(fs.existsSync(path.join(rootDir, 'tsconfig.app.json'))).toBe(true);
    expect(fs.existsSync(path.join(rootDir, 'tsconfig.node.json'))).toBe(true);

    setupFixtureNodeModules(rootDir, { includeVite: true });

    // Files inside dist/ should be ignored by the generated Vite config
    fs.mkdirSync(path.join(rootDir, 'dist'), { recursive: true });
    fs.writeFileSync(
      path.join(rootDir, 'dist', 'ignored.ts'),
      '// TODO: ignored generated output\nexport const ignored = 1;\n',
      'utf8'
    );

    const cleanLint = runEslint(rootDir, ['.', '--max-warnings', '0']);
    expect(cleanLint.error).toBeUndefined();
    expect(cleanLint.status).toBe(0);

    // Add a file with an ai-guardrails violation (orphan TODO)
    fs.writeFileSync(
      path.join(rootDir, 'src', 'violation.ts'),
      '// TODO: refactor this helper\nexport const broken = 42;\n',
      'utf8'
    );

    const dirtyLint = runEslint(rootDir, ['.', '--max-warnings', '0', '--format', 'json']);
    expect(dirtyLint.error).toBeUndefined();
    expect(dirtyLint.status).not.toBe(0);

    const results = JSON.parse(dirtyLint.stdout) as EslintJsonResult[];
    const allMessages = results.flatMap((entry) => entry.messages);
    expect(allMessages.filter((msg) => msg.fatal)).toEqual([]);
    expect(allMessages.some((msg) => msg.ruleId === 'ai-guardrails/no-orphan-todos')).toBe(true);
  }, 30000);

  it('lints a CommonJS non-React Vite project via eslint.config.mjs without React plugins or orphan tsconfigs', () => {
    fs.writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify(
        {
          name: 'vite-cjs-smoke-fixture',
          version: '1.0.0',
          private: true,
          dependencies: { vite: '^6.0.0' }
        },
        null,
        2
      ),
      'utf8'
    );
    fs.writeFileSync(
      path.join(rootDir, 'tsconfig.json'),
      JSON.stringify(
        {
          compilerOptions: {
            target: 'ES2022',
            module: 'ESNext',
            moduleResolution: 'bundler',
            strict: true,
            noEmit: true,
            skipLibCheck: true
          },
          include: ['src/**/*.ts']
        },
        null,
        2
      ),
      'utf8'
    );
    fs.mkdirSync(path.join(rootDir, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(rootDir, 'src', 'main.ts'),
      'export const answer = (x: number): number => x + 1;\n',
      'utf8'
    );

    const initRes = runBuiltCli(rootDir, ['init', '--yes', '--skip-install', '--skip-ai-rules']);
    expect(initRes.status).toBe(0);
    expect(fs.existsSync(path.join(rootDir, 'eslint.config.mjs'))).toBe(true);
    expect(fs.existsSync(path.join(rootDir, 'eslint.config.js'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, 'tsconfig.app.json'))).toBe(false);

    setupFixtureNodeModules(rootDir, { includeVite: false });

    const cleanLint = runEslint(rootDir, ['.', '--max-warnings', '0']);
    expect(cleanLint.error).toBeUndefined();
    expect(cleanLint.status).toBe(0);

    fs.writeFileSync(
      path.join(rootDir, 'src', 'violation.ts'),
      '// TODO: fix missing link\nexport const bad = 1;\n',
      'utf8'
    );
    const dirtyLint = runEslint(rootDir, ['.', '--max-warnings', '0', '--format', 'json']);
    expect(dirtyLint.status).not.toBe(0);
    const results = JSON.parse(dirtyLint.stdout) as EslintJsonResult[];
    const allMessages = results.flatMap((entry) => entry.messages);
    expect(allMessages.filter((msg) => msg.fatal)).toEqual([]);
    expect(allMessages.some((msg) => msg.ruleId === 'ai-guardrails/no-orphan-todos')).toBe(true);
  }, 30000);

  it('lints a generated Next.js project cleanly on valid files, ignores .next and out, and reports ai-guardrails violations on invalid files', () => {
    fs.writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify(
        {
          name: 'nextjs-smoke-fixture',
          version: '1.0.0',
          private: true,
          dependencies: { next: '^15.0.0' }
        },
        null,
        2
      ),
      'utf8'
    );
    fs.writeFileSync(
      path.join(rootDir, 'tsconfig.json'),
      JSON.stringify(
        {
          compilerOptions: {
            target: 'ES2022',
            module: 'ESNext',
            moduleResolution: 'bundler',
            strict: true,
            noEmit: true,
            skipLibCheck: true
          },
          include: ['src/**/*.ts', 'src/**/*.tsx']
        },
        null,
        2
      ),
      'utf8'
    );
    fs.mkdirSync(path.join(rootDir, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(rootDir, 'src', 'page.tsx'),
      'export function Page(): string {\n  return "ok";\n}\n',
      'utf8'
    );

    const initRes = runBuiltCli(rootDir, ['init', '--yes', '--skip-install', '--skip-ai-rules']);
    expect(initRes.status).toBe(0);
    expect(fs.existsSync(path.join(rootDir, 'eslint.config.mjs'))).toBe(true);
    expect(fs.existsSync(path.join(rootDir, 'tsconfig.app.json'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, 'tsconfig.node.json'))).toBe(false);

    // Intentionally omit eslint-plugin-react-refresh to prove Next.js config does not depend on it
    setupFixtureNodeModules(rootDir, { includeVite: false });

    // Files inside .next/ and out/ should be ignored by the generated Next.js config
    fs.mkdirSync(path.join(rootDir, '.next'), { recursive: true });
    fs.writeFileSync(
      path.join(rootDir, '.next', 'generated.ts'),
      '// TODO: ignored next build artifact\nexport const nextArtifact = 1;\n',
      'utf8'
    );
    fs.mkdirSync(path.join(rootDir, 'out'), { recursive: true });
    fs.writeFileSync(
      path.join(rootDir, 'out', 'exported.ts'),
      '// TODO: ignored static export\nexport const staticExport = 1;\n',
      'utf8'
    );

    const cleanLint = runEslint(rootDir, ['.', '--max-warnings', '0']);
    expect(cleanLint.error).toBeUndefined();
    expect(cleanLint.status).toBe(0);

    // Add a file with an ai-guardrails violation (orphan TODO)
    fs.writeFileSync(
      path.join(rootDir, 'src', 'violation.ts'),
      '// TODO: wire up real handler\nexport const pending = true;\n',
      'utf8'
    );

    const dirtyLint = runEslint(rootDir, ['.', '--max-warnings', '0', '--format', 'json']);
    expect(dirtyLint.error).toBeUndefined();
    expect(dirtyLint.status).not.toBe(0);

    const results = JSON.parse(dirtyLint.stdout) as EslintJsonResult[];
    const allMessages = results.flatMap((entry) => entry.messages);
    expect(allMessages.filter((msg) => msg.fatal)).toEqual([]);
    expect(allMessages.some((msg) => msg.ruleId === 'ai-guardrails/no-orphan-todos')).toBe(true);
  }, 30000);
});
