import fs from 'node:fs';
import path from 'node:path';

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
