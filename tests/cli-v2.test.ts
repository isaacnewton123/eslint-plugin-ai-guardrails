import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  AI_GUARDRAILS_END_MARKER,
  AI_GUARDRAILS_START_MARKER,
  renderAiInstruction
} from '../src/cli/ai-rules';
import { DEFAULT_CLI_OPTIONS, parseCliArgs } from '../src/cli/options';
import { buildInitPlan } from '../src/cli/planner';
import {
  ESLINT_FLAT_CONFIG_FILES,
  detectProjectProfile,
  needsJitiForTsConfig
} from '../src/cli/profile';

const repoRoot = path.resolve(__dirname, '..');
const cliPath = path.join(repoRoot, 'dist', 'cli.js');

const runBuiltCli = (cwd: string, args: string[], env?: NodeJS.ProcessEnv) => {
  const spawnArgs = process.platform === 'win32' ? [cliPath, ...args] : args;
  const bin = process.platform === 'win32' ? process.execPath : cliPath;
  return spawnSync(bin, spawnArgs, {
    cwd,
    env: env ? { ...process.env, ...env } : process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8'
  });
};

describe('CLI v2: options, ProjectProfile, 6 flat configs, multi-format, and jiti', () => {
  let rootDir: string;

  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-guardrails-v2-'));
  });

  afterEach(() => {
    fs.rmSync(rootDir, { recursive: true, force: true });
  });

  it('validates --framework and --config-format CLI flags strictly', () => {
    const valid = parseCliArgs(['init', '--framework', 'nextjs', '--config-format', 'ts']);
    expect(valid.error).toBeUndefined();
    expect(valid.options.framework).toBe('nextjs');
    expect(valid.options.configFormat).toBe('ts');

    for (const fmt of ['auto', 'esm', 'cjs', 'ts', 'js', 'mjs', 'mts', 'cts'] as const) {
      const parsed = parseCliArgs(['init', '--config-format', fmt]);
      expect(parsed.error).toBeUndefined();
      expect(parsed.options.configFormat).toBe(fmt);
    }

    expect(parseCliArgs(['init', '--framework', 'astro']).error).toMatch(/Invalid --framework/i);
    expect(parseCliArgs(['init', '--config-format', 'yaml']).error).toMatch(
      /Invalid --config-format/i
    );
  });

  it('detects all 6 ESLint flat config filenames in lookup order without shadowing', () => {
    for (const filename of ESLINT_FLAT_CONFIG_FILES) {
      const dir = path.join(rootDir, filename.replace(/\./g, '_'));
      fs.mkdirSync(dir, { recursive: true });
      const content =
        filename.endsWith('.cjs') || filename.endsWith('.cts')
          ? 'module.exports = [];\n'
          : 'export default [];\n';
      fs.writeFileSync(path.join(dir, filename), content, 'utf8');

      const plan = buildInitPlan(dir, { name: 'six-file-test' }, DEFAULT_CLI_OPTIONS);
      expect(plan.configFile).toBe(filename);
      expect(plan.files).toHaveLength(1);
      expect(plan.files[0].path).toBe(filename);
      expect(plan.files[0].action).toBe('merge');
      expect(plan.files[0].backupPath).toBe(`${filename}.bak`);
    }

    // Precedence check: .js wins over .ts when both exist
    const multiDir = path.join(rootDir, 'precedence');
    fs.mkdirSync(multiDir, { recursive: true });
    fs.writeFileSync(path.join(multiDir, 'eslint.config.ts'), 'export default [];\n', 'utf8');
    fs.writeFileSync(path.join(multiDir, 'eslint.config.js'), 'export default [];\n', 'utf8');
    expect(detectProjectProfile(multiDir, {}).existingEslintConfig).toBe('eslint.config.js');
  });

  it('prioritizes Next.js over Vite and gates Vite React plugins/scaffolding on React', () => {
    const hybridPkg = {
      dependencies: { next: '^15.0.0', react: '^19.0.0' },
      devDependencies: { vite: '^6.0.0' }
    };
    const hybridPlan = buildInitPlan(rootDir, hybridPkg, DEFAULT_CLI_OPTIONS);
    expect(hybridPlan.framework).toBe('nextjs');

    const overridden = buildInitPlan(rootDir, hybridPkg, {
      ...DEFAULT_CLI_OPTIONS,
      framework: 'vite'
    });
    expect(overridden.framework).toBe('vite');

    // Non-React Vite repo: no React plugins, no vite.config.ts, no split tsconfigs
    const vueVitePlan = buildInitPlan(
      rootDir,
      { dependencies: { vite: '^6.0.0', vue: '^3.5.0' } },
      DEFAULT_CLI_OPTIONS
    );
    expect(vueVitePlan.framework).toBe('vite');
    expect(vueVitePlan.configFile).toBe('eslint.config.mjs');
    expect(vueVitePlan.files.map((f) => f.path)).toEqual(['eslint.config.mjs']);
    expect(vueVitePlan.additionalDevDeps).not.toContain('eslint-plugin-react-hooks');
    expect(vueVitePlan.additionalDevDeps).not.toContain('eslint-plugin-react-refresh');
    expect(vueVitePlan.additionalDevDeps).not.toContain('vite-plugin-checker');
    expect(vueVitePlan.additionalDevDeps).not.toContain('@vitejs/plugin-react');

    // Greenfield Vite React repo: full scaffolding + @vitejs/plugin-react
    const reactVitePlan = buildInitPlan(
      rootDir,
      { type: 'module', dependencies: { vite: '^6.0.0', react: '^19.0.0' } },
      DEFAULT_CLI_OPTIONS
    );
    expect(reactVitePlan.configFile).toBe('eslint.config.js');
    expect(reactVitePlan.files.map((f) => f.path)).toEqual([
      'vite.config.ts',
      'eslint.config.js',
      'tsconfig.app.json',
      'tsconfig.node.json',
      'tsconfig.json'
    ]);
    expect(reactVitePlan.additionalDevDeps).toContain('@vitejs/plugin-react');
    expect(reactVitePlan.additionalDevDeps).toContain('vite-plugin-checker');
    expect(reactVitePlan.additionalDevDeps).toContain('eslint-plugin-react-hooks');
    expect(reactVitePlan.additionalDevDeps).toContain('eslint-plugin-react-refresh');
  });

  it('adds jiti for TypeScript flat configs on Node <24.3.0 and omits it on >=24.3.0', () => {
    expect(needsJitiForTsConfig('18.20.8')).toBe(true);
    expect(needsJitiForTsConfig('22.23.5')).toBe(true);
    expect(needsJitiForTsConfig('24.2.9')).toBe(true);
    expect(needsJitiForTsConfig('24.3.0')).toBe(false);
    expect(needsJitiForTsConfig('25.0.0')).toBe(false);

    const oldNodePlan = buildInitPlan(
      rootDir,
      { name: 'ts-app' },
      { ...DEFAULT_CLI_OPTIONS, configFormat: 'ts' },
      { nodeVersion: '22.23.5' }
    );
    expect(oldNodePlan.configFile).toBe('eslint.config.ts');
    expect(oldNodePlan.additionalDevDeps).toContain('jiti');
    expect(oldNodePlan.missingDeps).toContain('jiti');

    const newNodePlan = buildInitPlan(
      rootDir,
      { name: 'ts-app' },
      { ...DEFAULT_CLI_OPTIONS, configFormat: 'ts' },
      { nodeVersion: '24.3.0' }
    );
    expect(newNodePlan.additionalDevDeps).not.toContain('jiti');
    expect(newNodePlan.missingDeps).not.toContain('jiti');
  });

  it('removes superseded flat config with backup when --force changes --config-format', () => {
    fs.writeFileSync(path.join(rootDir, 'package.json'), '{"name":"fmt-switch"}\n', 'utf8');
    fs.writeFileSync(path.join(rootDir, 'eslint.config.mjs'), 'export default [];\n', 'utf8');

    const res = runBuiltCli(rootDir, [
      'init',
      '--yes',
      '--force',
      '--skip-install',
      '--skip-ai-rules',
      '--config-format',
      'cjs'
    ]);
    expect(res.status).toBe(0);
    expect(fs.existsSync(path.join(rootDir, 'eslint.config.mjs'))).toBe(false);
    expect(fs.readFileSync(path.join(rootDir, 'eslint.config.mjs.bak'), 'utf8')).toBe(
      'export default [];\n'
    );
    const cjs = fs.readFileSync(path.join(rootDir, 'eslint.config.cjs'), 'utf8');
    expect(cjs).toContain('module.exports = [');
  });
});

describe('CLI v2 E2E: AST merge, honest fallback, day-2 sync, and pre-flight PM probe', () => {
  let rootDir: string;

  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-guardrails-v2-e2e-'));
  });

  afterEach(() => {
    fs.rmSync(rootDir, { recursive: true, force: true });
  });

  it('AST-merges existing config, is idempotent on re-run, and reports AI-safe', () => {
    fs.writeFileSync(path.join(rootDir, 'package.json'), '{"name":"merge-e2e"}\n', 'utf8');
    const original = '// Keep header\nexport default [{ ignores: ["dist"] }];\n';
    fs.writeFileSync(path.join(rootDir, 'eslint.config.mjs'), original, 'utf8');

    const first = runBuiltCli(rootDir, ['init', '--yes', '--skip-install', '--skip-ai-rules']);
    expect(first.status).toBe(0);
    expect(first.stdout).toContain('Your project is now AI-safe.');
    expect(fs.readFileSync(path.join(rootDir, 'eslint.config.mjs.bak'), 'utf8')).toBe(original);

    const merged = fs.readFileSync(path.join(rootDir, 'eslint.config.mjs'), 'utf8');
    expect(merged).toContain('// Keep header');
    expect(merged).toContain('aiGuardrails.flatConfigs.recommended');

    const second = runBuiltCli(rootDir, ['init', '--yes', '--skip-install', '--skip-ai-rules']);
    expect(second.status).toBe(0);
    expect(second.stdout).toContain('skip eslint.config.mjs (already configured)');
    expect(second.stdout).toContain('Your project is now AI-safe.');
    expect(fs.readFileSync(path.join(rootDir, 'eslint.config.mjs'), 'utf8')).toBe(merged);
  });

  it('falls back honestly on dynamic/unparseable ESLint configs without claiming AI-safe', () => {
    fs.writeFileSync(path.join(rootDir, 'package.json'), '{"name":"dynamic-e2e"}\n', 'utf8');
    const dynamicConfig = 'module.exports = buildCustomConfig();\n';
    fs.writeFileSync(path.join(rootDir, 'eslint.config.cjs'), dynamicConfig, 'utf8');

    const res = runBuiltCli(rootDir, ['init', '--yes', '--skip-install', '--skip-ai-rules']);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("require('eslint-plugin-ai-guardrails')");
    expect(res.stdout).toContain('Manual ESLint config integration is still required');
    expect(res.stdout).not.toContain('Your project is now AI-safe.');
    expect(fs.readFileSync(path.join(rootDir, 'eslint.config.cjs'), 'utf8')).toBe(dynamicConfig);
  });

  it('syncs shared and dedicated AI rule files across presets without touching package.json', () => {
    const originalPkg = JSON.stringify({ name: 'sync-e2e', version: '1.0.0' }, null, 2);
    fs.writeFileSync(path.join(rootDir, 'package.json'), originalPkg, 'utf8');
    fs.writeFileSync(
      path.join(rootDir, 'eslint.config.mjs'),
      "import aiGuardrails from 'eslint-plugin-ai-guardrails';\nexport default [aiGuardrails.flatConfigs.recommended];\n",
      'utf8'
    );

    // Seed shared CLAUDE.md and legacy (pre-marker) dedicated Cursor rule + marker-managed Windsurf rule
    fs.writeFileSync(path.join(rootDir, 'CLAUDE.md'), '# Team Notes\n', 'utf8');
    fs.mkdirSync(path.join(rootDir, '.cursor', 'rules'), { recursive: true });
    fs.writeFileSync(
      path.join(rootDir, '.cursor', 'rules', 'ai-guardrails.mdc'),
      `---\nalwaysApply: true\n---\n\n${renderAiInstruction('recommended')}\n`,
      'utf8'
    );
    fs.mkdirSync(path.join(rootDir, '.windsurf', 'rules'), { recursive: true });
    fs.writeFileSync(
      path.join(rootDir, '.windsurf', 'rules', 'ai-guardrails.md'),
      `---\ntrigger: always_on\n---\n\n${AI_GUARDRAILS_START_MARKER}\nold\n${AI_GUARDRAILS_END_MARKER}\n\n## Custom Windsurf Note\n`,
      'utf8'
    );
    fs.mkdirSync(path.join(rootDir, '.kiro', 'steering'), { recursive: true });

    const syncRes = runBuiltCli(rootDir, ['sync', '--preset', 'strict', '--yes']);
    expect(syncRes.status).toBe(0);
    expect(syncRes.stdout).toContain('AI assistant rules synced!');
    expect(syncRes.stdout).toContain('currently uses "recommended"');

    // package.json must remain completely untouched
    expect(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')).toBe(originalPkg);

    const claude = fs.readFileSync(path.join(rootDir, 'CLAUDE.md'), 'utf8');
    expect(claude).toContain('# Team Notes');
    expect(claude).toContain('Files must not exceed 200 lines.');

    const cursor = fs.readFileSync(
      path.join(rootDir, '.cursor', 'rules', 'ai-guardrails.mdc'),
      'utf8'
    );
    expect(cursor).toContain(AI_GUARDRAILS_START_MARKER);
    expect(cursor).toContain('Files must not exceed 200 lines.');

    const windsurf = fs.readFileSync(
      path.join(rootDir, '.windsurf', 'rules', 'ai-guardrails.md'),
      'utf8'
    );
    expect(windsurf).toContain('## Custom Windsurf Note');
    expect(windsurf).toContain('Files must not exceed 200 lines.');

    const kiro = fs.readFileSync(
      path.join(rootDir, '.kiro', 'steering', 'ai-guardrails.md'),
      'utf8'
    );
    expect(kiro).toContain(AI_GUARDRAILS_START_MARKER);
    expect(kiro).toContain('Files must not exceed 200 lines.');
  });

  it('fails in pre-flight when detected package manager binary is missing without mutating workspace', () => {
    const originalPkg = JSON.stringify({ name: 'missing-pm-e2e', version: '1.0.0' }, null, 2);
    fs.writeFileSync(path.join(rootDir, 'package.json'), originalPkg, 'utf8');
    fs.writeFileSync(path.join(rootDir, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n', 'utf8');

    const res = spawnSync(process.execPath, [cliPath, 'init', '--yes', '--skip-ai-rules'], {
      cwd: rootDir,
      env: { ...process.env, PATH: path.join(rootDir, 'empty-bin') },
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8'
    });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('Package manager "pnpm" is not available');
    expect(res.stderr).toContain('--skip-install');
    expect(res.stdout).not.toContain('Your project is now AI-safe.');
    expect(fs.existsSync(path.join(rootDir, 'eslint.config.mjs'))).toBe(false);
    expect(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')).toBe(originalPkg);
  });
});
