import { fileExists, type PackageJson } from './utils';

/** ESLint flat config filenames in official ESLint lookup precedence order. */
export const ESLINT_FLAT_CONFIG_FILES = [
  'eslint.config.js',
  'eslint.config.mjs',
  'eslint.config.cjs',
  'eslint.config.ts',
  'eslint.config.mts',
  'eslint.config.cts'
] as const;

/** Union of all six ESLint flat config filenames. */
export type EslintFlatConfigFile = (typeof ESLINT_FLAT_CONFIG_FILES)[number];

/** Vite configuration filenames checked when detecting Vite projects. */
export const VITE_CONFIG_FILES = [
  'vite.config.ts',
  'vite.config.mts',
  'vite.config.cts',
  'vite.config.js',
  'vite.config.mjs',
  'vite.config.cjs'
] as const;

/** Workspace metadata inferred from package.json and config files. */
export type ProjectProfile = {
  isVite: boolean;
  isNext: boolean;
  isElysia: boolean;
  hasReact: boolean;
  hasTypeScript: boolean;
  isEsm: boolean;
  existingEslintConfig: EslintFlatConfigFile | null;
  existingViteConfig: string | null;
  hasTsConfig: boolean;
};

/** Returns true when package.json explicitly declares `"type": "module"`. */
export const isEsmPackage = (pkg: PackageJson): boolean => pkg.type === 'module';

/** Finds the first existing ESLint flat config in official lookup order. */
export const findExistingEslintConfig = (cwd: string): EslintFlatConfigFile | null => {
  for (const candidate of ESLINT_FLAT_CONFIG_FILES) {
    if (fileExists(cwd, candidate)) {
      return candidate;
    }
  }
  return null;
};

/** Finds the first existing Vite config file in the workspace root, or null. */
export const findExistingViteConfig = (cwd: string): string | null => {
  for (const candidate of VITE_CONFIG_FILES) {
    if (fileExists(cwd, candidate)) {
      return candidate;
    }
  }
  return null;
};

/** Detects framework, module format, React/TS usage, and existing configs. */
export const detectProjectProfile = (cwd: string, pkg: PackageJson): ProjectProfile => {
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  const existingViteConfig = findExistingViteConfig(cwd);
  const hasTsConfig = fileExists(cwd, 'tsconfig.json');

  return {
    isVite: Boolean(deps.vite) || existingViteConfig !== null,
    isNext: Boolean(deps.next),
    isElysia: Boolean(deps.elysia),
    hasReact: Boolean(deps.react || deps['react-dom']),
    hasTypeScript: Boolean(deps.typescript) || hasTsConfig,
    isEsm: isEsmPackage(pkg),
    existingEslintConfig: findExistingEslintConfig(cwd),
    existingViteConfig,
    hasTsConfig
  };
};

/** Returns true if a flat config filename uses a TypeScript extension. */
export const isTypeScriptConfigFile = (filename: string): boolean =>
  filename.endsWith('.ts') || filename.endsWith('.mts') || filename.endsWith('.cts');

/** Returns true if a flat config filename uses an explicit CJS extension. */
export const isCjsConfigFile = (filename: string): boolean =>
  filename.endsWith('.cjs') || filename.endsWith('.cts');

/** Returns true when Node.js < 24.3.0 needs `jiti` for TS configs. */
export const needsJitiForTsConfig = (nodeVersion: string = process.versions.node): boolean => {
  const clean = nodeVersion.replace(/^v/i, '');
  const [majorStr = '0', minorStr = '0'] = clean.split('.');
  const major = Number.parseInt(majorStr, 10);
  const minor = Number.parseInt(minorStr, 10);
  if (Number.isNaN(major) || Number.isNaN(minor)) {
    return true;
  }
  if (major < 24) return true;
  if (major > 24) return false;
  return minor < 3;
};
