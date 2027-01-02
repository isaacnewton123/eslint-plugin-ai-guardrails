import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { generateAiRules } from '../src/cli/ai-rules';
import { DEFAULT_CLI_OPTIONS, parseCliArgs } from '../src/cli/options';
import { buildInitPlan } from '../src/cli/planner';
import { backupFile, detectPackageManager, detectProject } from '../src/cli/utils';

const repoRoot = path.resolve(__dirname, '..');
const cliPath = path.join(repoRoot, 'dist', 'cli.js');

const runBuiltCli = (
  cwd: string,
  args: string[],
  options: { input?: string; ignoreStdin?: boolean } = {}
) => {
  const spawnArgs = process.platform === 'win32' ? [cliPath, ...args] : args;
  const bin = process.platform === 'win32' ? process.execPath : cliPath;

  if (options.ignoreStdin) {
    return spawnSync(bin, spawnArgs, {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8'
    });
  }

  return spawnSync(bin, spawnArgs, {
    cwd,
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
      version: false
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

    const filteredAiRules = parseCliArgs(['init', '--ai-rules=cursor,windsurf']);
    expect(filteredAiRules.error).toBeUndefined();
    expect(filteredAiRules.options.aiRules).toEqual(['cursor', 'windsurf']);

    const invalidAiRules = parseCliArgs(['init', '--ai-rules=cursor,invalid-ide']);
    expect(invalidAiRules.error).toMatch(/Invalid --ai-rules/i);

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

  it('preserves existing AI rule files by default and backs them up under force', () => {
    const cursorRule = path.join(workspaceDir, '.cursor', 'rules', 'ai-guardrails.md');
    fs.mkdirSync(path.dirname(cursorRule), { recursive: true });
    fs.writeFileSync(cursorRule, 'CUSTOM CURSOR RULES\n', 'utf8');

    generateAiRules(workspaceDir);
    expect(fs.readFileSync(cursorRule, 'utf8')).toBe('CUSTOM CURSOR RULES\n');
    expect(fs.existsSync(path.join(workspaceDir, '.windsurf/rules/ai-guardrails.md'))).toBe(true);

    generateAiRules(workspaceDir, { force: true });
    expect(fs.readFileSync(`${cursorRule}.bak`, 'utf8')).toBe('CUSTOM CURSOR RULES\n');
    expect(fs.readFileSync(cursorRule, 'utf8')).toContain('AI-Guardrails Mandatory Instructions');
  });
});

describe('CLI init safe mode, flags, and bug fixes (built binary)', () => {
  let rootDir: string;

  beforeAll(() => {
    const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
    execFileSync(process.execPath, [tscBin, '-p', 'tsconfig.json'], { cwd: repoRoot });
    execFileSync(process.execPath, [path.join(repoRoot, 'scripts', 'postbuild-cli.js')], {
      cwd: repoRoot
    });
  }, 30000);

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
    expect(res.stdout).toContain('skip vite.config.ts');
    expect(res.stdout).toContain('create eslint.config.js');
    expect(res.stdout).toContain('preserve .eslintrc.json');
    expect(res.stdout).toContain('skip "dev"');
    expect(res.stdout).toContain('add "lint": "eslint . --max-warnings 0"');
    expect(res.stdout).toContain('npm install --save-dev');
    expect(res.stdout).toContain('Dry run complete');

    expect(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')).toBe(originalPkg);
    expect(fs.readFileSync(path.join(rootDir, 'vite.config.ts'), 'utf8')).toBe(
      'export default {};\n'
    );
    expect(fs.existsSync(path.join(rootDir, 'eslint.config.js'))).toBe(false);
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
    expect(res.stdout).toContain('Skipped existing script "build"');

    expect(fs.readFileSync(path.join(rootDir, 'vite.config.ts'), 'utf8')).toBe('// custom vite\n');
    expect(fs.readFileSync(path.join(rootDir, 'tsconfig.json'), 'utf8')).toBe('{"custom":true}\n');
    expect(fs.readFileSync(path.join(rootDir, '.eslintrc.json'), 'utf8')).toBe('{"root":true}\n');
    expect(fs.readFileSync(path.join(rootDir, 'eslint.config.js'), 'utf8')).toBe(
      'export default [];\n'
    );
    expect(fs.existsSync(path.join(rootDir, '.windsurf'))).toBe(false);

    const updatedPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    expect(updatedPkg.scripts.lint).toBe('custom-lint');
    expect(updatedPkg.scripts.build).toBe('custom-build');
    expect(updatedPkg.scripts.typecheck).toBe('tsc --noEmit');
    expect(JSON.stringify(updatedPkg.scripts)).not.toContain('bun run');
    expect(JSON.stringify(updatedPkg.scripts)).not.toContain('bunx');
  });

  it('preserves existing generic eslint.config.mjs without duplicate export default', () => {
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
    expect(res.stdout).toContain('aiGuardrails.flatConfigs.recommended');

    const afterConfig = fs.readFileSync(path.join(rootDir, 'eslint.config.mjs'), 'utf8');
    expect(afterConfig).toBe(existingConfig);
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
    expect(updatedPkg.scripts.lint).toBe('eslint . --max-warnings 0');
    expect(updatedPkg.scripts.build).toBe('yarn lint && yarn typecheck && next build');
    expect(updatedPkg.scripts['lint:watch']).toContain('yarn dlx nodemon');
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
    expect(fs.existsSync(path.join(rootDir, '.cursor/rules/ai-guardrails.md'))).toBe(true);
    expect(fs.existsSync(path.join(rootDir, '.kiro/steering/ai-guardrails.md'))).toBe(true);
    expect(fs.existsSync(path.join(rootDir, '.windsurf/rules/ai-guardrails.md'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, '.agents/rules/ai-guardrails.md'))).toBe(false);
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
});
