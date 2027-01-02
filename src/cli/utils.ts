import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { c } from './colors';
import type { JsonValue } from './json';

/** Minimal shape of a project package.json manifest read by the CLI. */
export type PackageJson = {
  scripts?: Record<string, string>;
  devDependencies?: Record<string, string>;
  dependencies?: Record<string, string>;
  [key: string]: JsonValue | undefined;
};

/** Framework detection flags inferred from package.json and lockfiles. */
export type DetectedProject = {
  isVite: boolean;
  isNext: boolean;
  isElysia: boolean;
};

/** Supported Node.js package managers detected by the CLI. */
export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun';

const isPathInside = (root: string, candidate: string): boolean => {
  const rel = path.relative(root, candidate);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
};

const assertSafePathSegments = (rootReal: string, relPath: string): void => {
  // Walk segment-by-segment with lstatSync so symlinks cannot escape rootReal
  // before reaching the target path.
  const segments = relPath.split(path.sep).filter((segment) => segment.length > 0 && segment !== '.');
  let current = rootReal;
  for (let i = 0; i < segments.length; i += 1) {
    current = path.join(current, segments[i]);
    const isLast = i === segments.length - 1;
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(current);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        break;
      }
      throw err;
    }

    if (stat.isSymbolicLink()) {
      const offendingRel = path.relative(rootReal, current) || relPath;
      throw new Error(`Refusing to follow symbolic link: ${offendingRel}`);
    }

    if (!isLast && !stat.isDirectory()) {
      const offendingRel = path.relative(rootReal, current) || relPath;
      throw new Error(`Expected directory along path: ${offendingRel}`);
    }

    if (stat.isDirectory()) {
      const currentReal = fs.realpathSync(current);
      if (!isPathInside(rootReal, currentReal)) {
        const offendingRel = path.relative(rootReal, current) || relPath;
        throw new Error(`Refusing to access path outside workspace: ${offendingRel}`);
      }
    }
  }
};

/** Resolves and confines a target path strictly inside the workspace root. */
export const resolveSafePath = (
  cwd: string,
  targetPath: string
): { rootReal: string; safePath: string; relPath: string } => {
  if (!targetPath || targetPath.includes('\0')) {
    throw new Error(`Invalid target path: ${targetPath}`);
  }

  const resolvedCwd = path.resolve(cwd);
  const rootReal = fs.realpathSync(resolvedCwd);
  const resolvedTarget = path.resolve(resolvedCwd, targetPath);

  let relPath: string;
  if (isPathInside(resolvedCwd, resolvedTarget)) {
    relPath = path.relative(resolvedCwd, resolvedTarget);
  } else if (isPathInside(rootReal, resolvedTarget)) {
    relPath = path.relative(rootReal, resolvedTarget);
  } else {
    throw new Error(`Refusing to access path outside workspace: ${targetPath}`);
  }

  if (!relPath) {
    throw new Error(`Refusing to access workspace root as a file: ${targetPath}`);
  }

  const safePath = path.resolve(rootReal, relPath);
  if (!isPathInside(rootReal, safePath)) {
    throw new Error(`Refusing to access path outside workspace: ${relPath}`);
  }

  assertSafePathSegments(rootReal, relPath);

  return { rootReal, safePath, relPath };
};

const ensureSafeParentDir = (rootReal: string, relPath: string): void => {
  const segments = relPath.split(path.sep).filter((segment) => segment.length > 0 && segment !== '.');
  const dirSegments = segments.slice(0, -1);
  let current = rootReal;

  for (const segment of dirSegments) {
    current = path.join(current, segment);
    let stat: fs.Stats | null = null;
    try {
      stat = fs.lstatSync(current);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err;
      }
    }

    if (!stat) {
      fs.mkdirSync(current);
      // Re-lstat after mkdirSync to catch TOCTOU swaps with symlinks.
      stat = fs.lstatSync(current);
    }

    if (stat.isSymbolicLink()) {
      const offendingRel = path.relative(rootReal, current) || relPath;
      throw new Error(`Refusing to follow symbolic link: ${offendingRel}`);
    }

    if (!stat.isDirectory()) {
      const offendingRel = path.relative(rootReal, current) || relPath;
      throw new Error(`Expected directory along path: ${offendingRel}`);
    }
  }

  // Verify the final parent resolves inside rootReal against TOCTOU races.
  const parentReal = fs.realpathSync(current);
  if (!isPathInside(rootReal, parentReal)) {
    const offendingRel = path.relative(rootReal, current) || relPath;
    throw new Error(`Refusing to access path outside workspace: ${offendingRel}`);
  }
};

const readFileNoFollow = (safePath: string, relPath: string): string => {
  // Fall back to 0 on Windows where O_NOFOLLOW is undefined; lstat guards it.
  const noFollow = fs.constants.O_NOFOLLOW ?? 0;
  let fd: number;
  try {
    fd = fs.openSync(safePath, fs.constants.O_RDONLY | noFollow);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ELOOP') {
      throw new Error(`Refusing to follow symbolic link: ${relPath}`);
    }
    throw err;
  }

  try {
    return fs.readFileSync(fd, 'utf8');
  } finally {
    fs.closeSync(fd);
  }
};

/** Reads a UTF-8 file inside cwd while refusing symbolic links. */
export const readText = (cwd: string, targetPath: string): string => {
  const { safePath, relPath } = resolveSafePath(cwd, targetPath);
  return readFileNoFollow(safePath, relPath);
};

/** Parses a workspace JSON file safely, returning null if missing/invalid. */
export const readJson = <T>(cwd: string, targetPath: string): T | null => {
  const { safePath, relPath } = resolveSafePath(cwd, targetPath);
  try {
    return JSON.parse(readFileNoFollow(safePath, relPath)) as T;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || err instanceof SyntaxError) {
      return null;
    }
    throw err;
  }
};

/** Writes UTF-8 content inside cwd, creating safe parents without symlinks. */
export const writeText = (cwd: string, targetPath: string, content: string): void => {
  const { rootReal, safePath, relPath } = resolveSafePath(cwd, targetPath);
  ensureSafeParentDir(rootReal, relPath);

  // O_NOFOLLOW blocks symlink races on POSIX; Windows falls back to 0.
  const noFollow = fs.constants.O_NOFOLLOW ?? 0;
  const flags = fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_TRUNC | noFollow;
  let fd: number;
  try {
    fd = fs.openSync(safePath, flags, 0o666);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ELOOP') {
      throw new Error(`Refusing to follow symbolic link: ${relPath}`);
    }
    throw err;
  }

  try {
    fs.writeFileSync(fd, content, 'utf8');
  } finally {
    fs.closeSync(fd);
  }
};

/** Serializes a JSON payload with two-space indentation safely inside cwd. */
export const writeJson = (cwd: string, targetPath: string, value: JsonValue): void => {
  writeText(cwd, targetPath, `${JSON.stringify(value, null, 2)}\n`);
};

/** Checks whether a confined workspace path exists without following links. */
export const fileExists = (cwd: string, targetPath: string): boolean => {
  const { safePath } = resolveSafePath(cwd, targetPath);
  try {
    fs.lstatSync(safePath);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return false;
    }
    throw err;
  }
};

/** Deletes a confined non-symlink workspace file if it currently exists. */
export const removeFileIfExists = (cwd: string, targetPath: string): void => {
  const { rootReal, safePath, relPath } = resolveSafePath(cwd, targetPath);
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(safePath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return;
    }
    throw err;
  }

  if (stat.isSymbolicLink()) {
    throw new Error(`Refusing to follow symbolic link: ${relPath}`);
  }

  const parentReal = fs.realpathSync(path.dirname(safePath));
  if (!isPathInside(rootReal, parentReal)) {
    throw new Error(`Refusing to access path outside workspace: ${relPath}`);
  }

  fs.unlinkSync(safePath);
};

/** Copies an existing confined file to a `.bak` sibling before overwriting. */
export const backupFile = (cwd: string, targetPath: string): string | null => {
  if (!fileExists(cwd, targetPath)) {
    return null;
  }
  const backupPath = `${targetPath}.bak`;
  const content = readText(cwd, targetPath);
  writeText(cwd, backupPath, content);
  return backupPath;
};

/** Infers whether the workspace uses Vite, Next.js, or Elysia/Bun. */
export const detectProject = (cwd: string, pkg: PackageJson): DetectedProject => {
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  return {
    isVite: Boolean(deps.vite) || fileExists(cwd, 'vite.config.ts'),
    isNext: Boolean(deps.next),
    isElysia: Boolean(deps.elysia),
  };
};

/** Detects the active workspace package manager from lockfile presence. */
export const detectPackageManager = (cwd: string): PackageManager => {
  if (fileExists(cwd, 'pnpm-lock.yaml')) return 'pnpm';
  if (fileExists(cwd, 'yarn.lock')) return 'yarn';
  if (fileExists(cwd, 'bun.lockb') || fileExists(cwd, 'bun.lock')) return 'bun';
  return 'npm';
};

const runCommand = (cwd: string, command: string, args: string[]): void => {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (result.status !== 0) {
    console.error(c.red(`Failed to execute: ${command} ${args.join(' ')}`));
    process.exit(result.status ?? 1);
  }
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
): void => {
  const missing = getMissingDeps(pkg, additionalDevDeps);
  if (missing.length === 0) return;

  console.log(c.cyan(`Installing missing dependencies: ${missing.join(', ')}...`));
  runCommand(cwd, pm, getInstallArgs(pm, missing));
};
