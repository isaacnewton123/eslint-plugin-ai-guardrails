import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { generateAiRules } from '../src/cli/ai-rules';
import { c, shouldUseColor } from '../src/cli/colors';
import { DEFAULT_CLI_OPTIONS, parseCliArgs } from '../src/cli/options';
import { buildInitPlan } from '../src/cli/planner';
import { backupFile, detectPackageManager, detectProject } from '../src/cli/utils';

const repoRoot = path.resolve(__dirname, '..');
const cliPath = path.join(repoRoot, 'dist', 'cli.js');
const ANSI_ESCAPE = '\x1b[';

const runBuiltCli = (
  cwd: string,
  args: string[],
  options: { input?: string; ignoreStdin?: boolean; env?: NodeJS.ProcessEnv } = {}
) => {
  const spawnArgs = process.platform === 'win32' ? [cliPath, ...args] : args;
  const bin = process.platform === 'win32' ? process.execPath : cliPath;
  const env = options.env ? { ...process.env, ...options.env } : process.env;

  if (options.ignoreStdin) {
    return spawnSync(bin, spawnArgs, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8'
    });
  }

  return spawnSync(bin, spawnArgs, {
    cwd,
    env,
    input: options.input,
    encoding: 'utf8'
  });
};

describe('CLI unit helpers: parseCliArgs, detectProject, backupFile', () => {
  let rootDir: string;
  let workspaceDir: string;
  let outsideDir: string;

  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-guardrails-unit-'));
    workspaceDir = path.join(rootDir, 'workspace');
    outsideDir = path.join(rootDir, 'outside');
    fs.mkdirSync(workspaceDir, { recursive: true });
    fs.mkdirSync(outsideDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(rootDir, { recursive: true, force: true });
  });

  it('parses all init CLI flags and rejects unknown flags', () => {
    const parsed = parseCliArgs([
      'init',
      '--yes',
      '--dry-run',
      '--force',
      '--skip-ai-rules',
      '--skip-install'
    ]);
    expect(parsed.error).toBeUndefined();
    expect(parsed.command).toBe('init');
    expect(parsed.options).toEqual({
      yes: true,
      dryRun: true,
      force: true,
      skipAiRules: true,
      skipInstall: true,
      help: false,
      version: false,
      preset: 'recommended'
    });

    const shortParsed = parseCliArgs(['init', '-y']);
    expect(shortParsed.error).toBeUndefined();
    expect(shortParsed.options.yes).toBe(true);

    const versionParsed = parseCliArgs(['--version']);
    expect(versionParsed.error).toBeUndefined();
    expect(versionParsed.options.version).toBe(true);

    const shortVersionParsed = parseCliArgs(['-v']);
    expect(shortVersionParsed.error).toBeUndefined();
    expect(shortVersionParsed.options.version).toBe(true);

    const filteredAiTools = parseCliArgs(['init', '--ai-tools=cursor,claude,agents']);
    expect(filteredAiTools.error).toBeUndefined();
    expect(filteredAiTools.options.aiTools).toEqual(['cursor', 'claude', 'agents']);

    const allAiTools = parseCliArgs(['init', '--ai-tools=all']);
    expect(allAiTools.error).toBeUndefined();
    expect(allAiTools.options.aiTools).toEqual([
      'agents',
      'claude',
      'copilot',
      'cursor',
      'windsurf',
      'kiro'
    ]);

    const filteredAiRules = parseCliArgs(['init', '--ai-rules=cursor,windsurf']);
    expect(filteredAiRules.error).toBeUndefined();
    expect(filteredAiRules.options.aiTools).toEqual(['cursor', 'windsurf']);

    const invalidAiTools = parseCliArgs(['init', '--ai-tools=cursor,invalid-ide']);
    expect(invalidAiTools.error).toMatch(/Invalid --ai-tools/i);

    const invalidAiRules = parseCliArgs(['init', '--ai-rules=cursor,invalid-ide']);
    expect(invalidAiRules.error).toMatch(/Invalid --ai-rules/i);

    const strictPreset = parseCliArgs(['init', '--preset=strict']);
    expect(strictPreset.error).toBeUndefined();
    expect(strictPreset.options.preset).toBe('strict');

    const invalidPreset = parseCliArgs(['init', '--preset=ultra']);
    expect(invalidPreset.error).toMatch(/Invalid --preset/i);

    const invalid = parseCliArgs(['init', '--not-a-real-flag']);
    expect(invalid.error).toBeDefined();
  });

  it('includes @eslint/js in Vite and Next.js additionalDevDeps and omits react-refresh in Next.js', () => {
    const vitePlan = buildInitPlan(
      workspaceDir,
      { dependencies: { vite: '^6.0.0' } },
      DEFAULT_CLI_OPTIONS
    );
    expect(vitePlan.additionalDevDeps).toContain('@eslint/js');
    expect(vitePlan.missingDeps).toContain('@eslint/js');

    const nextPlan = buildInitPlan(
      workspaceDir,
      { dependencies: { next: '^15.0.0' } },
      DEFAULT_CLI_OPTIONS
    );
    expect(nextPlan.additionalDevDeps).toContain('@eslint/js');
    expect(nextPlan.additionalDevDeps).not.toContain('eslint-plugin-react-refresh');
    expect(nextPlan.missingDeps).toContain('@eslint/js');
  });

  it('does not classify non-Elysia Bun repos with bun.lock or bun.lockb as Elysia', () => {
    fs.writeFileSync(path.join(workspaceDir, 'bun.lock'), '', 'utf8');
    expect(detectPackageManager(workspaceDir)).toBe('bun');
    expect(detectProject(workspaceDir, { dependencies: { hono: '^4.0.0' } })).toEqual({
      isVite: false,
      isNext: false,
      isElysia: false
    });

    fs.rmSync(path.join(workspaceDir, 'bun.lock'));
    fs.writeFileSync(path.join(workspaceDir, 'bun.lockb'), '', 'utf8');
    expect(detectPackageManager(workspaceDir)).toBe('bun');
    expect(detectProject(workspaceDir, { dependencies: { express: '^4.0.0' } })).toEqual({
      isVite: false,
      isNext: false,
      isElysia: false
    });

    expect(detectProject(workspaceDir, { dependencies: { elysia: '^1.0.0' } })).toEqual({
      isVite: false,
      isNext: false,
      isElysia: true
    });
  });

  it('creates .bak backups inside workspace and refuses symlinked backup targets', () => {
    fs.writeFileSync(path.join(workspaceDir, 'eslint.config.mjs'), 'original\n', 'utf8');
    const created = backupFile(workspaceDir, 'eslint.config.mjs');
    expect(created).toBe('eslint.config.mjs.bak');
    expect(fs.readFileSync(path.join(workspaceDir, 'eslint.config.mjs.bak'), 'utf8')).toBe(
      'original\n'
    );

    const canary = path.join(outsideDir, 'canary.txt');
    fs.writeFileSync(canary, 'SAFE\n', 'utf8');
    fs.rmSync(path.join(workspaceDir, 'eslint.config.mjs.bak'));
    fs.symlinkSync(canary, path.join(workspaceDir, 'eslint.config.mjs.bak'));

    expect(() => backupFile(workspaceDir, 'eslint.config.mjs')).toThrow(/symbolic link/i);
    expect(fs.readFileSync(canary, 'utf8')).toBe('SAFE\n');
  });

  it('preserves existing dedicated AI rule files by default and backs them up under force', () => {
    const cursorRule = path.join(workspaceDir, '.cursor', 'rules', 'ai-guardrails.mdc');
    fs.mkdirSync(path.dirname(cursorRule), { recursive: true });
    fs.writeFileSync(cursorRule, 'CUSTOM CURSOR RULES\n', 'utf8');

    generateAiRules(workspaceDir, { tools: ['cursor', 'windsurf'] });
    expect(fs.readFileSync(cursorRule, 'utf8')).toBe('CUSTOM CURSOR RULES\n');
    expect(fs.existsSync(path.join(workspaceDir, '.windsurf/rules/ai-guardrails.md'))).toBe(true);

    generateAiRules(workspaceDir, { force: true, tools: ['cursor', 'windsurf'] });
    expect(fs.readFileSync(`${cursorRule}.bak`, 'utf8')).toBe('CUSTOM CURSOR RULES\n');
    expect(fs.readFileSync(cursorRule, 'utf8')).toContain('AI-Guardrails Mandatory Instructions');
  });
});

describe('detectPackageManager ancestor traversal, packageManager field, and user agent', () => {
  let rootDir: string;
  let originalUserAgent: string | undefined;

  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-guardrails-pm-'));
    originalUserAgent = process.env.npm_config_user_agent;
    delete process.env.npm_config_user_agent;
  });

  afterEach(() => {
    if (originalUserAgent === undefined) {
      delete process.env.npm_config_user_agent;
    } else {
      process.env.npm_config_user_agent = originalUserAgent;
    }
    fs.rmSync(rootDir, { recursive: true, force: true });
  });

  it('detects ancestor lockfiles from nested monorepo sub-packages', () => {
    const repoDir = path.join(rootDir, 'monorepo');
    const subPkgDir = path.join(repoDir, 'apps', 'web');
    fs.mkdirSync(path.join(repoDir, '.git'), { recursive: true });
    fs.mkdirSync(subPkgDir, { recursive: true });

    fs.writeFileSync(path.join(repoDir, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n', 'utf8');
    expect(detectPackageManager(subPkgDir)).toBe('pnpm');

    fs.rmSync(path.join(repoDir, 'pnpm-lock.yaml'));
    fs.writeFileSync(path.join(repoDir, 'yarn.lock'), '', 'utf8');
    expect(detectPackageManager(subPkgDir)).toBe('yarn');

    fs.rmSync(path.join(repoDir, 'yarn.lock'));
    fs.writeFileSync(path.join(repoDir, 'bun.lock'), '', 'utf8');
    expect(detectPackageManager(subPkgDir)).toBe('bun');

    fs.rmSync(path.join(repoDir, 'bun.lock'));
    fs.writeFileSync(path.join(repoDir, 'bun.lockb'), '', 'utf8');
    expect(detectPackageManager(subPkgDir)).toBe('bun');

    fs.rmSync(path.join(repoDir, 'bun.lockb'));
    fs.writeFileSync(path.join(repoDir, 'package-lock.json'), '{}', 'utf8');
    expect(detectPackageManager(subPkgDir)).toBe('npm');
  });

  it('prefers package.json packageManager field over lockfiles in the same directory and ancestors', () => {
    const repoDir = path.join(rootDir, 'repo');
    const subPkgDir = path.join(repoDir, 'apps', 'web');
    fs.mkdirSync(path.join(repoDir, '.git'), { recursive: true });
    fs.mkdirSync(subPkgDir, { recursive: true });

    fs.writeFileSync(path.join(repoDir, 'package-lock.json'), '{}', 'utf8');
    fs.writeFileSync(
      path.join(repoDir, 'package.json'),
      JSON.stringify({ name: 'root', packageManager: 'pnpm@9.12.0' }),
      'utf8'
    );
    expect(detectPackageManager(subPkgDir)).toBe('pnpm');

    fs.writeFileSync(
      path.join(subPkgDir, 'package.json'),
      JSON.stringify({ name: 'web', packageManager: 'yarn@4.5.0' }),
      'utf8'
    );
    fs.writeFileSync(path.join(subPkgDir, 'pnpm-lock.yaml'), '', 'utf8');
    expect(detectPackageManager(subPkgDir)).toBe('yarn');

    fs.writeFileSync(
      path.join(subPkgDir, 'package.json'),
      JSON.stringify({ name: 'web', packageManager: 'bun@1.1.30' }),
      'utf8'
    );
    expect(detectPackageManager(subPkgDir)).toBe('bun');

    fs.writeFileSync(
      path.join(subPkgDir, 'package.json'),
      JSON.stringify({ name: 'web', packageManager: 'npm@10.9.0' }),
      'utf8'
    );
    expect(detectPackageManager(subPkgDir)).toBe('npm');
  });

  it('stops ancestor traversal after checking the directory containing .git', () => {
    const outerDir = path.join(rootDir, 'outer');
    const repoDir = path.join(outerDir, 'repo');
    const subPkgDir = path.join(repoDir, 'packages', 'ui');
    fs.mkdirSync(path.join(repoDir, '.git'), { recursive: true });
    fs.mkdirSync(subPkgDir, { recursive: true });

    fs.writeFileSync(path.join(outerDir, 'pnpm-lock.yaml'), '', 'utf8');
    expect(detectPackageManager(subPkgDir)).toBe('npm');

    fs.writeFileSync(path.join(repoDir, 'yarn.lock'), '', 'utf8');
    expect(detectPackageManager(subPkgDir)).toBe('yarn');

    // Also stop at a .git file (e.g., git worktree or submodule).
    const worktreeRepo = path.join(outerDir, 'worktree');
    const worktreeSub = path.join(worktreeRepo, 'apps', 'api');
    fs.mkdirSync(worktreeSub, { recursive: true });
    fs.writeFileSync(path.join(worktreeRepo, '.git'), 'gitdir: ../.git/worktrees/wt\n', 'utf8');
    expect(detectPackageManager(worktreeSub)).toBe('npm');
  });

  it('falls through cleanly on invalid package.json or broken symlinks', () => {
    const repoDir = path.join(rootDir, 'broken-meta');
    const subPkgDir = path.join(repoDir, 'apps', 'web');
    fs.mkdirSync(path.join(repoDir, '.git'), { recursive: true });
    fs.mkdirSync(subPkgDir, { recursive: true });

    fs.writeFileSync(path.join(subPkgDir, 'package.json'), '{ invalid json', 'utf8');
    fs.symlinkSync(path.join(rootDir, 'missing-target'), path.join(repoDir, 'package.json'));
    fs.writeFileSync(path.join(repoDir, 'pnpm-lock.yaml'), '', 'utf8');

    expect(detectPackageManager(subPkgDir)).toBe('pnpm');
  });

  it('falls back to npm_config_user_agent only when no workspace metadata or lockfile matches', () => {
    const repoDir = path.join(rootDir, 'ua-repo');
    const subPkgDir = path.join(repoDir, 'apps', 'web');
    fs.mkdirSync(path.join(repoDir, '.git'), { recursive: true });
    fs.mkdirSync(subPkgDir, { recursive: true });

    process.env.npm_config_user_agent = 'pnpm/9.12.0 npm/? node/v22.0.0 linux x64';
    expect(detectPackageManager(subPkgDir)).toBe('pnpm');

    process.env.npm_config_user_agent = 'yarn/4.5.0 npm/? node/v22.0.0 linux x64';
    expect(detectPackageManager(subPkgDir)).toBe('yarn');

    process.env.npm_config_user_agent = 'bun/1.1.30 npm/? node/v22.0.0 linux x64';
    expect(detectPackageManager(subPkgDir)).toBe('bun');

    process.env.npm_config_user_agent = 'npm/10.9.0 node/v22.0.0 linux x64';
    expect(detectPackageManager(subPkgDir)).toBe('npm');

    // Workspace lockfile takes precedence over npx/npm user agent.
    fs.writeFileSync(path.join(repoDir, 'pnpm-lock.yaml'), '', 'utf8');
    expect(detectPackageManager(subPkgDir)).toBe('pnpm');
  });
});

describe('CLI colors: NO_COLOR, FORCE_COLOR, and TTY handling', () => {
  let originalNoColor: string | undefined;
  let originalForceColor: string | undefined;
  let originalIsTtyDescriptor: PropertyDescriptor | undefined;

  const setStdoutIsTty = (value: boolean | undefined): void => {
    Object.defineProperty(process.stdout, 'isTTY', {
      value,
      configurable: true,
      writable: true
    });
  };

  beforeEach(() => {
    originalNoColor = process.env.NO_COLOR;
    originalForceColor = process.env.FORCE_COLOR;
    originalIsTtyDescriptor = Object.getOwnPropertyDescriptor(process.stdout, 'isTTY');
    delete process.env.NO_COLOR;
    delete process.env.FORCE_COLOR;
  });

  afterEach(() => {
    if (originalNoColor === undefined) {
      delete process.env.NO_COLOR;
    } else {
      process.env.NO_COLOR = originalNoColor;
    }
    if (originalForceColor === undefined) {
      delete process.env.FORCE_COLOR;
    } else {
      process.env.FORCE_COLOR = originalForceColor;
    }
    if (originalIsTtyDescriptor) {
      Object.defineProperty(process.stdout, 'isTTY', originalIsTtyDescriptor);
    } else {
      delete (process.stdout as { isTTY?: boolean }).isTTY;
    }
  });

  it('follows process.stdout.isTTY when NO_COLOR and FORCE_COLOR are unset', () => {
    setStdoutIsTty(false);
    expect(shouldUseColor()).toBe(false);
    expect(c.green('ok')).toBe('ok');
    expect(c.yellow('warn')).toBe('warn');
    expect(c.cyan('info')).toBe('info');
    expect(c.red('err')).toBe('err');
    expect(c.magenta('hi')).toBe('hi');
    expect(c.bold('strong')).toBe('strong');

    setStdoutIsTty(true);
    expect(shouldUseColor()).toBe(true);
    expect(c.green('ok')).toBe('\x1b[32mok\x1b[0m');
    expect(c.bold('strong')).toBe('\x1b[1mstrong\x1b[0m');
  });

  it('disables colors when NO_COLOR is set and non-empty, even with TTY or FORCE_COLOR', () => {
    setStdoutIsTty(true);
    process.env.FORCE_COLOR = '1';
    process.env.NO_COLOR = '1';

    expect(shouldUseColor()).toBe(false);
    expect(c.red('fail')).toBe('fail');

    // Per no-color.org, an empty NO_COLOR string does not disable colors.
    process.env.NO_COLOR = '';
    expect(shouldUseColor()).toBe(true);
    expect(c.red('fail')).toBe('\x1b[31mfail\x1b[0m');
  });

  it('honors FORCE_COLOR for non-zero values and disables for 0/false', () => {
    setStdoutIsTty(false);
    process.env.FORCE_COLOR = '1';
    expect(shouldUseColor()).toBe(true);
    expect(c.cyan('hello')).toBe('\x1b[36mhello\x1b[0m');

    setStdoutIsTty(true);
    process.env.FORCE_COLOR = '0';
    expect(shouldUseColor()).toBe(false);
    expect(c.cyan('hello')).toBe('hello');

    process.env.FORCE_COLOR = 'false';
    expect(shouldUseColor()).toBe(false);
    expect(c.cyan('hello')).toBe('hello');
  });
});

describe('CLI init safe mode, flags, and bug fixes (built binary)', () => {
  let rootDir: string;

  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-guardrails-init-e2e-'));
  });

  afterEach(() => {
    fs.rmSync(rootDir, { recursive: true, force: true });
  });

  it('fails cleanly with usage instructions on non-interactive EOF stdin without --yes', () => {
    fs.writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify({ name: 'non-interactive-test', version: '1.0.0' }, null, 2),
      'utf8'
    );

    const res = runBuiltCli(rootDir, ['init'], { ignoreStdin: true });
    expect(res.status).toBe(1);
    const combined = `${res.stdout}\n${res.stderr}`;
    expect(combined).toContain('Non-interactive stdin');
    expect(combined).toContain('--yes');
    expect(combined).toContain('--dry-run');
    expect(fs.existsSync(path.join(rootDir, 'eslint.config.mjs'))).toBe(false);
  });

  it('--dry-run prints complete plan and makes zero filesystem changes', () => {
    const originalPkg = JSON.stringify(
      {
        name: 'dry-run-vite',
        version: '1.0.0',
        dependencies: { vite: '^6.0.0' },
        scripts: { dev: 'custom-dev' }
      },
      null,
      2
    );
    fs.writeFileSync(path.join(rootDir, 'package.json'), originalPkg, 'utf8');
    fs.writeFileSync(path.join(rootDir, 'vite.config.ts'), 'export default {};\n', 'utf8');
    fs.writeFileSync(path.join(rootDir, '.eslintrc.json'), '{}\n', 'utf8');

    const res = runBuiltCli(rootDir, ['init', '--dry-run'], { ignoreStdin: true });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('Detected framework: Vite');
    expect(res.stdout).toContain('Mode: dry-run');
    expect(res.stdout).toContain('create eslint.config.mjs');
    expect(res.stdout).toContain('preserve .eslintrc.json');
    expect(res.stdout).toContain('add "lint": "eslint . --max-warnings 0"');
    expect(res.stdout).toContain('npm install --save-dev');
    expect(res.stdout).toContain('Dry run complete');

    expect(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')).toBe(originalPkg);
    expect(fs.readFileSync(path.join(rootDir, 'vite.config.ts'), 'utf8')).toBe(
      'export default {};\n'
    );
    expect(fs.existsSync(path.join(rootDir, 'eslint.config.mjs'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, '.windsurf'))).toBe(false);
  });

  it('preserves existing Vite/TS/ESLint/script files by default and prints manual hints', () => {
    fs.writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify(
        {
          name: 'existing-vite',
          version: '1.0.0',
          dependencies: { vite: '^6.0.0' },
          scripts: { lint: 'custom-lint', build: 'custom-build' }
        },
        null,
        2
      ),
      'utf8'
    );
    fs.writeFileSync(path.join(rootDir, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n', 'utf8');
    fs.writeFileSync(path.join(rootDir, 'vite.config.ts'), '// custom vite\n', 'utf8');
    fs.writeFileSync(path.join(rootDir, 'tsconfig.json'), '{"custom":true}\n', 'utf8');
    fs.writeFileSync(path.join(rootDir, '.eslintrc.json'), '{"root":true}\n', 'utf8');
    fs.writeFileSync(path.join(rootDir, 'eslint.config.js'), 'export default [];\n', 'utf8');

    const res = runBuiltCli(rootDir, ['init', '--yes', '--skip-install', '--skip-ai-rules'], {
      ignoreStdin: true
    });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('Detected framework: Vite');
    expect(res.stdout).toContain('Detected package manager: pnpm');
    expect(res.stdout).toContain('Manual integration next steps');
    expect(res.stdout).toContain('Skipped existing script "lint"');

    expect(fs.readFileSync(path.join(rootDir, 'vite.config.ts'), 'utf8')).toBe('// custom vite\n');
    expect(fs.readFileSync(path.join(rootDir, 'tsconfig.json'), 'utf8')).toBe('{"custom":true}\n');
    expect(fs.readFileSync(path.join(rootDir, '.eslintrc.json'), 'utf8')).toBe('{"root":true}\n');
    expect(fs.readFileSync(path.join(rootDir, 'eslint.config.js.bak'), 'utf8')).toBe(
      'export default [];\n'
    );
    expect(fs.readFileSync(path.join(rootDir, 'eslint.config.js'), 'utf8')).toContain(
      'aiGuardrails.flatConfigs.recommended'
    );
    expect(fs.existsSync(path.join(rootDir, '.windsurf'))).toBe(false);

    const updatedPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    expect(updatedPkg.scripts.lint).toBe('custom-lint');
    expect(updatedPkg.scripts.build).toBe('custom-build');
    expect(updatedPkg.scripts.typecheck).toBe('tsc --noEmit');
    expect(JSON.stringify(updatedPkg.scripts)).not.toContain('bun run');
    expect(JSON.stringify(updatedPkg.scripts)).not.toContain('bunx');
  });

  it('AST-merges existing generic eslint.config.mjs with backup and without duplicate export default', () => {
    const existingConfig =
      'import js from "@eslint/js";\n\nexport default [js.configs.recommended];\n';
    fs.writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify({ name: 'generic-existing', version: '1.0.0' }, null, 2),
      'utf8'
    );
    fs.writeFileSync(path.join(rootDir, 'eslint.config.mjs'), existingConfig, 'utf8');

    const res = runBuiltCli(rootDir, ['init', '--yes', '--skip-install', '--skip-ai-rules'], {
      ignoreStdin: true
    });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('merge eslint.config.mjs');

    expect(fs.readFileSync(path.join(rootDir, 'eslint.config.mjs.bak'), 'utf8')).toBe(
      existingConfig
    );
    const afterConfig = fs.readFileSync(path.join(rootDir, 'eslint.config.mjs'), 'utf8');
    expect(afterConfig).toContain('aiGuardrails.flatConfigs.recommended');
    expect(afterConfig).toContain('js.configs.recommended');
    expect(afterConfig.match(/export default/g)?.length).toBe(1);

    const updatedPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    expect(updatedPkg.scripts.lint).toBe('eslint . --max-warnings 0');
    expect(updatedPkg.scripts.typecheck).toBe('tsc --noEmit');
  });

  it('classifies non-Elysia Bun project as Generic and does not overwrite with Elysia scripts', () => {
    fs.writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify(
        {
          name: 'hono-bun-app',
          version: '1.0.0',
          dependencies: { hono: '^4.0.0' }
        },
        null,
        2
      ),
      'utf8'
    );
    fs.writeFileSync(path.join(rootDir, 'bun.lock'), '', 'utf8');

    const res = runBuiltCli(rootDir, ['init', '--yes', '--skip-install', '--skip-ai-rules'], {
      ignoreStdin: true
    });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('Detected framework: Generic');
    expect(res.stdout).toContain('Detected package manager: bun');

    const updatedPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    expect(updatedPkg.scripts).toEqual({
      lint: 'eslint . --max-warnings 0',
      typecheck: 'tsc --noEmit'
    });
  });

  it('--force creates .bak backups before overwriting configs, scripts, legacy eslintrc, and AI rules', () => {
    fs.writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify(
        {
          name: 'force-nextjs',
          version: '1.0.0',
          dependencies: { next: '^15.0.0' },
          scripts: { lint: 'old-lint' }
        },
        null,
        2
      ),
      'utf8'
    );
    fs.writeFileSync(path.join(rootDir, 'yarn.lock'), '', 'utf8');
    fs.writeFileSync(path.join(rootDir, 'eslint.config.mjs'), 'export default [];\n', 'utf8');
    fs.writeFileSync(path.join(rootDir, '.eslintrc.json'), '{"legacy":true}\n', 'utf8');

    const res = runBuiltCli(rootDir, ['init', '--yes', '--force', '--skip-install'], {
      ignoreStdin: true
    });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('Detected framework: Next.js');
    expect(res.stdout).toContain('Detected package manager: yarn');

    expect(fs.readFileSync(path.join(rootDir, 'eslint.config.mjs.bak'), 'utf8')).toBe(
      'export default [];\n'
    );
    expect(fs.readFileSync(path.join(rootDir, 'eslint.config.mjs'), 'utf8')).toContain(
      'aiGuardrails.flatConfigs.recommended'
    );
    expect(fs.existsSync(path.join(rootDir, '.eslintrc.json'))).toBe(false);
    expect(fs.readFileSync(path.join(rootDir, '.eslintrc.json.bak'), 'utf8')).toBe(
      '{"legacy":true}\n'
    );
    expect(fs.existsSync(path.join(rootDir, 'package.json.bak'))).toBe(true);

    const updatedPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    expect(updatedPkg.scripts).toEqual({
      lint: 'eslint . --max-warnings 0',
      typecheck: 'tsc --noEmit'
    });
    expect(JSON.stringify(updatedPkg.scripts)).not.toContain('nodemon');
    expect(JSON.stringify(updatedPkg.scripts)).not.toContain('bun run');
    expect(JSON.stringify(updatedPkg.scripts)).not.toContain('bunx');
  });

  it('prints package version for --version and -v and exits 0', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')) as {
      version: string;
    };

    const longRes = runBuiltCli(rootDir, ['--version'], { ignoreStdin: true });
    expect(longRes.status).toBe(0);
    expect(longRes.stdout.trim()).toBe(pkg.version);

    const shortRes = runBuiltCli(rootDir, ['-v'], { ignoreStdin: true });
    expect(shortRes.status).toBe(0);
    expect(shortRes.stdout.trim()).toBe(pkg.version);
  });

  it('exits 1 with stderr usage error on unknown subcommand or unknown flag', () => {
    const unknownCmd = runBuiltCli(rootDir, ['bogus'], { ignoreStdin: true });
    expect(unknownCmd.status).toBe(1);
    expect(unknownCmd.stderr).toContain('Unknown command: bogus');
    expect(unknownCmd.stderr).toContain('Usage:');

    const unknownFlag = runBuiltCli(rootDir, ['init', '--bogus'], { ignoreStdin: true });
    expect(unknownFlag.status).toBe(1);
    expect(unknownFlag.stderr).toContain('--bogus');
    expect(unknownFlag.stderr).toContain('Usage:');
  });

  it('surfaces package.json SyntaxError clearly before prompting', () => {
    fs.writeFileSync(path.join(rootDir, 'package.json'), '{ "name": "broken", }\n', 'utf8');

    const res = runBuiltCli(rootDir, ['init'], { ignoreStdin: true });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('Invalid JSON in package.json:');
    expect(res.stdout).not.toContain('Proceed?');
  });

  it('generates only selected AI rule files when --ai-rules=<platforms> is passed', () => {
    fs.writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify({ name: 'ai-rules-filter', version: '1.0.0' }, null, 2),
      'utf8'
    );

    const res = runBuiltCli(
      rootDir,
      ['init', '--yes', '--skip-install', '--ai-rules=cursor,kiro'],
      { ignoreStdin: true }
    );
    expect(res.status).toBe(0);
    expect(fs.existsSync(path.join(rootDir, '.cursor/rules/ai-guardrails.mdc'))).toBe(true);
    expect(fs.existsSync(path.join(rootDir, '.kiro/steering/ai-guardrails.md'))).toBe(true);
    expect(fs.existsSync(path.join(rootDir, '.windsurf/rules/ai-guardrails.md'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, 'AGENTS.md'))).toBe(false);
  });

  it('handles generic ESLint v8 .eslintrc.json safely under safe mode and backs up + removes under --force', () => {
    fs.writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify({ name: 'generic-v8', version: '1.0.0' }, null, 2),
      'utf8'
    );
    fs.writeFileSync(path.join(rootDir, '.eslintrc.json'), '{"root":true}\n', 'utf8');

    const safeRes = runBuiltCli(rootDir, ['init', '--yes', '--skip-install', '--skip-ai-rules'], {
      ignoreStdin: true
    });
    expect(safeRes.status).toBe(0);
    expect(fs.existsSync(path.join(rootDir, '.eslintrc.json'))).toBe(true);
    expect(fs.existsSync(path.join(rootDir, 'eslint.config.mjs'))).toBe(true);

    const forceRes = runBuiltCli(
      rootDir,
      ['init', '--yes', '--force', '--skip-install', '--skip-ai-rules'],
      { ignoreStdin: true }
    );
    expect(forceRes.status).toBe(0);
    expect(fs.existsSync(path.join(rootDir, '.eslintrc.json'))).toBe(false);
    expect(fs.readFileSync(path.join(rootDir, '.eslintrc.json.bak'), 'utf8')).toBe(
      '{"root":true}\n'
    );
  });

  it('falls back to root AGENTS.md in an empty repo without creating unused tool directories', () => {
    fs.writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify({ name: 'greenfield-app', version: '1.0.0' }, null, 2),
      'utf8'
    );

    const res = runBuiltCli(rootDir, ['init', '--yes', '--skip-install'], { ignoreStdin: true });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('--ai-tools');
    expect(fs.existsSync(path.join(rootDir, 'AGENTS.md'))).toBe(true);
    expect(fs.readFileSync(path.join(rootDir, 'AGENTS.md'), 'utf8')).toContain(
      'Files must not exceed 300 lines.'
    );
    expect(fs.existsSync(path.join(rootDir, '.windsurf'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, '.cursor'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, '.agents'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, '.kiro'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, 'CLAUDE.md'))).toBe(false);
  });

  it('does not treat generic .github/workflows as a Copilot marker', () => {
    fs.writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify({ name: 'github-workflows-only', version: '1.0.0' }, null, 2),
      'utf8'
    );
    fs.mkdirSync(path.join(rootDir, '.github', 'workflows'), { recursive: true });
    fs.writeFileSync(path.join(rootDir, '.github', 'workflows', 'ci.yml'), 'name: CI\n', 'utf8');

    const res = runBuiltCli(rootDir, ['init', '--yes', '--skip-install'], { ignoreStdin: true });
    expect(res.status).toBe(0);
    expect(fs.existsSync(path.join(rootDir, 'AGENTS.md'))).toBe(true);
    expect(fs.existsSync(path.join(rootDir, '.github', 'copilot-instructions.md'))).toBe(false);
  });

  it('auto-detects existing CLAUDE.md and Copilot instructions, merges safely with .bak backups, and updates in-place on --preset strict', () => {
    fs.writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify({ name: 'claude-copilot-repo', version: '1.0.0' }, null, 2),
      'utf8'
    );
    const originalClaude = '# Project Notes\n\nKeep architecture clean.\n';
    const originalCopilot = '# Copilot Repo Rules\n\nPrefer pure functions.\n';
    fs.writeFileSync(path.join(rootDir, 'CLAUDE.md'), originalClaude, 'utf8');
    fs.mkdirSync(path.join(rootDir, '.github'), { recursive: true });
    fs.writeFileSync(
      path.join(rootDir, '.github', 'copilot-instructions.md'),
      originalCopilot,
      'utf8'
    );

    const firstRes = runBuiltCli(rootDir, ['init', '--yes', '--skip-install'], {
      ignoreStdin: true
    });
    expect(firstRes.status).toBe(0);
    expect(firstRes.stdout).toContain('merge CLAUDE.md');
    expect(firstRes.stdout).toContain('merge .github/copilot-instructions.md');
    expect(fs.existsSync(path.join(rootDir, '.windsurf'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, '.cursor'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, '.agents'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, '.kiro'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, 'AGENTS.md'))).toBe(false);

    const mergedClaude = fs.readFileSync(path.join(rootDir, 'CLAUDE.md'), 'utf8');
    expect(mergedClaude).toContain(originalClaude.trim());
    expect(mergedClaude).toContain('<!-- ai-guardrails:start -->');
    expect(mergedClaude).toContain('<!-- ai-guardrails:end -->');
    expect(mergedClaude).toContain('Files must not exceed 300 lines.');
    expect(mergedClaude).toContain('Functions must not exceed 50 lines.');
    expect(fs.readFileSync(path.join(rootDir, 'CLAUDE.md.bak'), 'utf8')).toBe(originalClaude);

    const mergedCopilot = fs.readFileSync(
      path.join(rootDir, '.github', 'copilot-instructions.md'),
      'utf8'
    );
    expect(mergedCopilot).toContain(originalCopilot.trim());
    expect(mergedCopilot).toContain('<!-- ai-guardrails:start -->');

    // Add trailing user notes after the delimited block to verify full surrounding preservation
    const claudeWithFooter = `${mergedClaude}\n## Custom Footer\nDo not delete.\n`;
    fs.writeFileSync(path.join(rootDir, 'CLAUDE.md'), claudeWithFooter, 'utf8');

    const strictRes = runBuiltCli(
      rootDir,
      ['init', '--yes', '--skip-install', '--preset', 'strict'],
      { ignoreStdin: true }
    );
    expect(strictRes.status).toBe(0);

    const strictClaude = fs.readFileSync(path.join(rootDir, 'CLAUDE.md'), 'utf8');
    expect(strictClaude).toContain(originalClaude.trim());
    expect(strictClaude).toContain('## Custom Footer\nDo not delete.');
    expect(strictClaude).toContain('Files must not exceed 200 lines.');
    expect(strictClaude).toContain('Functions must not exceed 30 lines.');
    expect(strictClaude).toContain('BOTH a valid issue tracker link AND a `YYYY-MM-DD`');
    expect(strictClaude).toContain('TODO(YYYY-MM-DD)');
    expect(strictClaude).not.toMatch(/\b2026-\d{2}-\d{2}\b/);
    expect(strictClaude.match(/<!-- ai-guardrails:start -->/g)?.length).toBe(1);
    expect(strictClaude.match(/<!-- ai-guardrails:end -->/g)?.length).toBe(1);

    // Re-running with the same strict preset is idempotent (skip)
    const repeatRes = runBuiltCli(
      rootDir,
      ['init', '--yes', '--skip-install', '--preset', 'strict'],
      { ignoreStdin: true }
    );
    expect(repeatRes.status).toBe(0);
    expect(repeatRes.stdout).toContain('skip CLAUDE.md (already up to date)');
  });

  it('supports --ai-tools cursor,claude,agents --preset strict with synced ESLint config and .mdc frontmatter', () => {
    fs.writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify({ name: 'strict-multi-tool', version: '1.0.0' }, null, 2),
      'utf8'
    );

    const res = runBuiltCli(
      rootDir,
      [
        'init',
        '--yes',
        '--skip-install',
        '--ai-tools',
        'cursor,claude,agents',
        '--preset',
        'strict'
      ],
      { ignoreStdin: true }
    );
    expect(res.status).toBe(0);

    const eslintConfig = fs.readFileSync(path.join(rootDir, 'eslint.config.mjs'), 'utf8');
    expect(eslintConfig).toContain('aiGuardrails.flatConfigs.strict');

    const cursorMdc = fs.readFileSync(
      path.join(rootDir, '.cursor', 'rules', 'ai-guardrails.mdc'),
      'utf8'
    );
    expect(cursorMdc).toMatch(/^---\nalwaysApply: true\n---/);
    expect(cursorMdc).toContain('Files must not exceed 200 lines.');
    expect(cursorMdc).toContain('Functions must not exceed 30 lines.');

    expect(fs.readFileSync(path.join(rootDir, 'CLAUDE.md'), 'utf8')).toContain(
      'Files must not exceed 200 lines.'
    );
    expect(fs.readFileSync(path.join(rootDir, 'AGENTS.md'), 'utf8')).toContain(
      'Files must not exceed 200 lines.'
    );
    expect(fs.existsSync(path.join(rootDir, '.windsurf'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, '.kiro'))).toBe(false);
  });

  it('supports --ai-tools cursor,copilot and --preset relaxed', () => {
    fs.writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify({ name: 'relaxed-cursor-copilot', version: '1.0.0' }, null, 2),
      'utf8'
    );

    const res = runBuiltCli(
      rootDir,
      ['init', '--yes', '--skip-install', '--ai-tools', 'cursor,copilot', '--preset', 'relaxed'],
      { ignoreStdin: true }
    );
    expect(res.status).toBe(0);
    expect(fs.readFileSync(path.join(rootDir, 'eslint.config.mjs'), 'utf8')).toContain(
      'aiGuardrails.flatConfigs.relaxed'
    );

    const cursorMdc = fs.readFileSync(
      path.join(rootDir, '.cursor', 'rules', 'ai-guardrails.mdc'),
      'utf8'
    );
    expect(cursorMdc).toMatch(/^---\nalwaysApply: true\n---/);
    expect(cursorMdc).toContain('Files must not exceed 500 lines.');
    expect(cursorMdc).toContain('Functions must not exceed 80 lines.');

    const copilotFile = fs.readFileSync(
      path.join(rootDir, '.github', 'copilot-instructions.md'),
      'utf8'
    );
    expect(copilotFile).toContain('Files must not exceed 500 lines.');
  });

  it('--dry-run --ai-tools claude,cursor prints exact create and merge actions without modifying disk', () => {
    fs.writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify({ name: 'dry-run-merge', version: '1.0.0' }, null, 2),
      'utf8'
    );
    const originalClaude = '# Existing Claude Rules\n';
    fs.writeFileSync(path.join(rootDir, 'CLAUDE.md'), originalClaude, 'utf8');

    const res = runBuiltCli(rootDir, ['init', '--dry-run', '--ai-tools', 'claude,cursor'], {
      ignoreStdin: true
    });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('merge CLAUDE.md (backup: CLAUDE.md.bak)');
    expect(res.stdout).toContain('create .cursor/rules/ai-guardrails.mdc');
    expect(res.stdout).toContain('Dry run complete');

    expect(fs.readFileSync(path.join(rootDir, 'CLAUDE.md'), 'utf8')).toBe(originalClaude);
    expect(fs.existsSync(path.join(rootDir, 'CLAUDE.md.bak'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, '.cursor'))).toBe(false);
  });

  it('exits non-zero with valid choices on invalid --ai-tools or --preset values', () => {
    const badTools = runBuiltCli(rootDir, ['init', '--ai-tools', 'unknown-bot'], {
      ignoreStdin: true
    });
    expect(badTools.status).toBe(1);
    expect(badTools.stderr).toContain('Invalid --ai-tools');
    expect(badTools.stderr).toContain('agents, claude, copilot, cursor, windsurf, kiro, all');
    expect(badTools.stderr).toContain('Usage:');

    const badPreset = runBuiltCli(rootDir, ['init', '--preset', 'extreme'], {
      ignoreStdin: true
    });
    expect(badPreset.status).toBe(1);
    expect(badPreset.stderr).toContain('Invalid --preset');
    expect(badPreset.stderr).toContain('relaxed, recommended, strict');
    expect(badPreset.stderr).toContain('Usage:');
  });

  it('detects ancestor pnpm lockfile in monorepo sub-packages and strips ANSI codes in non-TTY output', () => {
    const subPkgDir = path.join(rootDir, 'apps', 'web');
    fs.mkdirSync(path.join(rootDir, '.git'), { recursive: true });
    fs.mkdirSync(subPkgDir, { recursive: true });
    fs.writeFileSync(path.join(rootDir, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n', 'utf8');
    fs.writeFileSync(
      path.join(subPkgDir, 'package.json'),
      JSON.stringify({ name: '@acme/web', version: '1.0.0' }, null, 2),
      'utf8'
    );

    const plainRes = runBuiltCli(subPkgDir, ['init', '--dry-run'], {
      ignoreStdin: true,
      env: { NO_COLOR: '', FORCE_COLOR: '', npm_config_user_agent: 'npm/10.9.0 node/v22.0.0' }
    });
    expect(plainRes.status).toBe(0);
    expect(plainRes.stdout).toContain('Detected package manager: pnpm');
    expect(plainRes.stdout).toContain('pnpm add -D');
    expect(plainRes.stdout).not.toContain(ANSI_ESCAPE);

    const forcedRes = runBuiltCli(subPkgDir, ['init', '--dry-run'], {
      ignoreStdin: true,
      env: { NO_COLOR: '', FORCE_COLOR: '1' }
    });
    expect(forcedRes.status).toBe(0);
    expect(forcedRes.stdout).toContain(ANSI_ESCAPE);

    const noColorRes = runBuiltCli(subPkgDir, ['init', '--dry-run'], {
      ignoreStdin: true,
      env: { NO_COLOR: '1', FORCE_COLOR: '1' }
    });
    expect(noColorRes.status).toBe(0);
    expect(noColorRes.stdout).not.toContain(ANSI_ESCAPE);
  });
});
