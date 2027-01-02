import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { c } from './colors';
import type { PackageJson } from './utils';

/** Supported Node.js package managers detected by the CLI. */
export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun';

const LOCKFILE_MANAGERS: ReadonlyArray<readonly [string, PackageManager]> = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['package-lock.json', 'npm']
];

const PACKAGE_MANAGER_PREFIXES: ReadonlyArray<readonly [string, PackageManager]> = [
  ['pnpm@', 'pnpm'],
  ['yarn@', 'yarn'],
  ['bun@', 'bun'],
  ['npm@', 'npm']
];

const safeHasEntry = (dir: string, entry: string): boolean => {
  try {
    fs.lstatSync(path.join(dir, entry));
    return true;
  } catch {
    return false;
  }
};

const parsePackageManagerField = (value: unknown): PackageManager | null => {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  for (const [prefix, pm] of PACKAGE_MANAGER_PREFIXES) {
    if (normalized.startsWith(prefix)) {
      return pm;
    }
  }
  return null;
};

const safeReadPackageManagerField = (dir: string): PackageManager | null => {
  try {
    const raw = fs.readFileSync(path.join(dir, 'package.json'), 'utf8');
    const parsed = JSON.parse(raw) as { packageManager?: unknown } | null;
    return parsePackageManagerField(parsed?.packageManager);
  } catch {
    return null;
  }
};

const detectFromDirectory = (dir: string): PackageManager | null => {
  const fromManifest = safeReadPackageManagerField(dir);
  if (fromManifest) return fromManifest;

  for (const [lockfile, pm] of LOCKFILE_MANAGERS) {
    if (safeHasEntry(dir, lockfile)) {
      return pm;
    }
  }
  return null;
};

const parseUserAgent = (userAgent: string | undefined): PackageManager | null => {
  if (!userAgent) return null;
  const firstToken = userAgent.trim().toLowerCase().split(/\s+/)[0] ?? '';
  if (firstToken.startsWith('pnpm/') || firstToken === 'pnpm') return 'pnpm';
  if (firstToken.startsWith('yarn/') || firstToken === 'yarn') return 'yarn';
  if (firstToken.startsWith('bun/') || firstToken === 'bun') return 'bun';
  if (firstToken.startsWith('npm/') || firstToken === 'npm') return 'npm';
  return null;
};

/** Detects the workspace package manager from manifests, lockfiles, or env. */
export const detectPackageManager = (cwd: string): PackageManager => {
  let current = path.resolve(cwd);

  while (true) {
    const detected = detectFromDirectory(current);
    if (detected) return detected;

    if (safeHasEntry(current, '.git')) {
      break;
    }

    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }

  return parseUserAgent(process.env.npm_config_user_agent) ?? 'npm';
};

/** Structured result returned by package manager pre-flight checks. */
export type PackageManagerProbeResult = { ok: true } | { ok: false; error: string };

/** Structured result returned by dependency installation commands. */
export type InstallResult =
  | { ok: true; skipped?: boolean }
  | { ok: false; command: string; exitCode: number; errorMessage?: string };

/** Probes whether a package manager binary is available on PATH. */
export const probePackageManager = (
  pm: PackageManager,
  cwd: string = process.cwd()
): PackageManagerProbeResult => {
  const result = spawnSync(pm, ['--version'], {
    cwd,
    stdio: 'pipe',
    encoding: 'utf8',
    shell: process.platform === 'win32'
  });

  if (result.error) {
    return { ok: false, error: result.error.message };
  }
  if (result.status !== 0) {
    const stderr = (result.stderr ?? '').trim();
    return {
      ok: false,
      error: stderr || `${pm} --version exited with status ${result.status ?? 1}`
    };
  }
  return { ok: true };
};

const runCommand = (cwd: string, command: string, args: string[]): InstallResult => {
  const rendered = `${command} ${args.join(' ')}`;
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32'
  });
  if (result.error) {
    return { ok: false, command: rendered, exitCode: 1, errorMessage: result.error.message };
  }
  if (result.status !== 0) {
    return {
      ok: false,
      command: rendered,
      exitCode: result.status ?? 1,
      errorMessage: `Command exited with status ${result.status ?? 1}`
    };
  }
  return { ok: true };
};

const getInstalledDeps = (pkg: PackageJson): Set<string> => {
  const installed = new Set<string>();
  for (const record of [pkg.dependencies, pkg.devDependencies]) {
    for (const name of Object.keys(record ?? {})) {
      installed.add(name);
    }
  }
  return installed;
};

const BASE_REQUIRED_DEV_DEPS = [
  'eslint',
  'eslint-plugin-ai-guardrails',
  '@typescript-eslint/parser',
  'typescript',
  'typescript-eslint'
];

/** Returns required devDependencies not yet listed in package.json. */
export const getMissingDeps = (pkg: PackageJson, additionalDevDeps: string[] = []): string[] => {
  const required = [...BASE_REQUIRED_DEV_DEPS, ...additionalDevDeps];
  const installed = getInstalledDeps(pkg);
  return required.filter((name) => !installed.has(name));
};

/** Builds CLI arguments to install devDependencies for a package manager. */
export const getInstallArgs = (pm: PackageManager, missing: string[]): string[] => {
  const installArgsByPm: Record<PackageManager, string[]> = {
    npm: ['install', '--save-dev', ...missing],
    pnpm: ['add', '-D', ...missing],
    yarn: ['add', '-D', ...missing],
    bun: ['add', '-d', ...missing]
  };
  return installArgsByPm[pm];
};

/** Formats a printable install command for missing dependencies, or null. */
export const formatInstallCommand = (pm: PackageManager, missing: string[]): string | null => {
  if (missing.length === 0) return null;
  return `${pm} ${getInstallArgs(pm, missing).join(' ')}`;
};

/** Installs missing peer and framework devDependencies via the detected PM. */
export const ensureDeps = (
  cwd: string,
  pkg: PackageJson,
  pm: PackageManager,
  additionalDevDeps: string[] = []
): InstallResult => {
  const missing = getMissingDeps(pkg, additionalDevDeps);
  if (missing.length === 0) return { ok: true, skipped: true };

  console.log(c.cyan(`Installing missing dependencies: ${missing.join(', ')}...`));
  return runCommand(cwd, pm, getInstallArgs(pm, missing));
};
