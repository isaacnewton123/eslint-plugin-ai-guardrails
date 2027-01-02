import { getSelectedAiRulePlatforms } from './ai-rules';
import type { CliOptions } from './options';
import { type Framework, getFrameworkScripts, TPLS } from './templates';
import {
  type PackageJson,
  type PackageManager,
  detectPackageManager,
  detectProject,
  fileExists,
  formatInstallCommand,
  getMissingDeps
} from './utils';

/** Legacy ESLint v8 configuration filenames checked during migration. */
export const LEGACY_ESLINT_FILES = [
  '.eslintrc',
  '.eslintrc.json',
  '.eslintrc.js',
  '.eslintrc.cjs',
  '.eslintrc.yaml',
  '.eslintrc.yml'
];

/** Planned create, overwrite, or skip operation for a workspace file. */
export type FileAction = {
  path: string;
  action: 'create' | 'overwrite' | 'skip';
  content: string;
  backupPath?: string;
  manualHint?: string;
};

/** Planned removal or preservation action for a legacy ESLint config file. */
export type RemoveAction = {
  path: string;
  action: 'remove' | 'skip';
  backupPath?: string;
};

/** Planned addition, overwrite, or skip action for a package.json script. */
export type ScriptAction = {
  key: string;
  value: string;
  action: 'add' | 'overwrite' | 'skip';
  existingValue?: string;
};

/** Complete dry-run/execution plan computed before mutating a workspace. */
export type InitPlan = {
  framework: Framework;
  frameworkLabel: string;
  packageManager: PackageManager;
  files: FileAction[];
  legacyRemovals: RemoveAction[];
  scripts: ScriptAction[];
  aiRules: FileAction[];
  additionalDevDeps: string[];
  missingDeps: string[];
  installCommand: string | null;
};

const FRAMEWORK_LABELS: Record<Framework, string> = {
  vite: 'Vite',
  nextjs: 'Next.js',
  elysia: 'Elysia',
  generic: 'Generic'
};

const EXTRA_DEPS_BY_FRAMEWORK: Record<Framework, string[]> = {
  vite: [
    '@eslint/js',
    'vite-plugin-checker',
    'globals',
    'eslint-plugin-react-hooks',
    'eslint-plugin-react-refresh'
  ],
  nextjs: ['@eslint/js', 'globals', 'eslint-plugin-react-hooks'],
  elysia: [],
  generic: []
};

const resolveFramework = (cwd: string, pkg: PackageJson): Framework => {
  const detected = detectProject(cwd, pkg);
  if (detected.isVite) return 'vite';
  if (detected.isNext) return 'nextjs';
  if (detected.isElysia) return 'elysia';
  return 'generic';
};

const planFile = (
  cwd: string,
  targetPath: string,
  content: string,
  force: boolean,
  manualHint?: string
): FileAction => {
  const exists = fileExists(cwd, targetPath);
  if (!exists) {
    return { path: targetPath, action: 'create', content };
  }
  if (force) {
    return {
      path: targetPath,
      action: 'overwrite',
      content,
      backupPath: `${targetPath}.bak`
    };
  }
  return { path: targetPath, action: 'skip', content, manualHint };
};

const planEslintConfig = (
  cwd: string,
  preferred: 'eslint.config.js' | 'eslint.config.mjs',
  content: string,
  force: boolean
): FileAction => {
  const alternate = preferred === 'eslint.config.js' ? 'eslint.config.mjs' : 'eslint.config.js';
  const target = !fileExists(cwd, preferred) && fileExists(cwd, alternate) ? alternate : preferred;
  return planFile(cwd, target, content, force, TPLS.generic.eslintConfigSnippet);
};

const VITE_CHECKER_HINT = `// Add vite-plugin-checker in vite.config.ts:
checker({
  typescript: { tsconfigPath: './tsconfig.app.json' },
  eslint: { lintCommand: 'eslint "./src/**/*.{ts,tsx}" --max-warnings 0', useFlatConfig: true },
})`;

const planFrameworkFiles = (cwd: string, framework: Framework, force: boolean): FileAction[] => {
  if (framework === 'vite') {
    return [
      planFile(cwd, 'vite.config.ts', TPLS.vite.viteConfigTs, force, VITE_CHECKER_HINT),
      planEslintConfig(cwd, 'eslint.config.js', TPLS.vite.eslintConfigJs, force),
      planFile(
        cwd,
        'tsconfig.app.json',
        `${JSON.stringify(TPLS.vite.tsconfigAppJson, null, 2)}\n`,
        force
      ),
      planFile(
        cwd,
        'tsconfig.node.json',
        `${JSON.stringify(TPLS.vite.tsconfigNodeJson, null, 2)}\n`,
        force
      ),
      planFile(cwd, 'tsconfig.json', TPLS.vite.tsconfigJson, force)
    ];
  }
  if (framework === 'nextjs') {
    return [planEslintConfig(cwd, 'eslint.config.mjs', TPLS.nextjs.eslintConfigMjs, force)];
  }
  if (framework === 'elysia') {
    return [planEslintConfig(cwd, 'eslint.config.mjs', TPLS.elysia.eslintConfigMjs, force)];
  }
  const genericTarget = fileExists(cwd, 'eslint.config.js')
    ? 'eslint.config.js'
    : 'eslint.config.mjs';
  return [
    planFile(
      cwd,
      genericTarget,
      TPLS.elysia.eslintConfigMjs,
      force,
      TPLS.generic.eslintConfigSnippet
    )
  ];
};

const planLegacyRemovals = (cwd: string, force: boolean): RemoveAction[] => {
  const actions: RemoveAction[] = [];
  for (const file of LEGACY_ESLINT_FILES) {
    if (!fileExists(cwd, file)) continue;
    actions.push(
      force
        ? { path: file, action: 'remove', backupPath: `${file}.bak` }
        : { path: file, action: 'skip' }
    );
  }
  return actions;
};

const planScripts = (
  pkg: PackageJson,
  framework: Framework,
  pm: PackageManager,
  force: boolean
): ScriptAction[] => {
  const desired = getFrameworkScripts(framework, pm);
  const existing = pkg.scripts ?? {};
  return Object.entries(desired).map(([key, value]) => {
    const current = existing[key];
    if (current === undefined) {
      return { key, value, action: 'add' };
    }
    if (force) {
      return { key, value, action: 'overwrite', existingValue: current };
    }
    return { key, value, action: 'skip', existingValue: current };
  });
};

const planAiRules = (cwd: string, options: CliOptions): FileAction[] => {
  if (options.skipAiRules) return [];
  return getSelectedAiRulePlatforms(options.aiRules).map((platform) =>
    planFile(cwd, platform.name, platform.content, options.force)
  );
};

/** Computes the full non-destructive or forced initialization plan. */
export const buildInitPlan = (cwd: string, pkg: PackageJson, options: CliOptions): InitPlan => {
  const framework = resolveFramework(cwd, pkg);
  const packageManager = detectPackageManager(cwd);
  const additionalDevDeps = EXTRA_DEPS_BY_FRAMEWORK[framework];
  const missingDeps = options.skipInstall ? [] : getMissingDeps(pkg, additionalDevDeps);

  return {
    framework,
    frameworkLabel: FRAMEWORK_LABELS[framework],
    packageManager,
    files: planFrameworkFiles(cwd, framework, options.force),
    legacyRemovals: planLegacyRemovals(cwd, options.force),
    scripts: planScripts(pkg, framework, packageManager, options.force),
    aiRules: planAiRules(cwd, options),
    additionalDevDeps,
    missingDeps,
    installCommand: formatInstallCommand(packageManager, missingDeps)
  };
};
