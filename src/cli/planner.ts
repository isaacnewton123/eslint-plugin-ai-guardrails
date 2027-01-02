import type { PresetName } from '../configs/presets';
import {
  type AiRuleFileAction,
  type AiToolId,
  type AiToolsSource,
  planAiRuleActions
} from './ai-rules';
import type { CliOptions } from './options';
import {
  type Framework,
  getFrameworkEslintConfig,
  getFrameworkScripts,
  getGenericEslintSnippet,
  TPLS
} from './templates';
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
  action: 'create' | 'merge' | 'overwrite' | 'skip';
  content: string;
  backupPath?: string;
  manualHint?: string;
  skipReason?: string;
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
  preset: PresetName;
  files: FileAction[];
  legacyRemovals: RemoveAction[];
  scripts: ScriptAction[];
  aiRules: AiRuleFileAction[];
  selectedAiTools: AiToolId[];
  aiToolsSource: AiToolsSource | 'skipped';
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
  force: boolean,
  preset: PresetName
): FileAction => {
  const alternate = preferred === 'eslint.config.js' ? 'eslint.config.mjs' : 'eslint.config.js';
  const target = !fileExists(cwd, preferred) && fileExists(cwd, alternate) ? alternate : preferred;
  return planFile(cwd, target, content, force, getGenericEslintSnippet(preset));
};

const VITE_CHECKER_HINT = `// Add vite-plugin-checker in vite.config.ts:
checker({
  typescript: { tsconfigPath: './tsconfig.app.json' },
  eslint: { lintCommand: 'eslint "./src/**/*.{ts,tsx}" --max-warnings 0', useFlatConfig: true },
})`;

const planFrameworkFiles = (
  cwd: string,
  framework: Framework,
  force: boolean,
  preset: PresetName
): FileAction[] => {
  const eslintContent = getFrameworkEslintConfig(framework, preset);

  if (framework === 'vite') {
    return [
      planFile(cwd, 'vite.config.ts', TPLS.vite.viteConfigTs, force, VITE_CHECKER_HINT),
      planEslintConfig(cwd, 'eslint.config.js', eslintContent, force, preset),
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
    return [planEslintConfig(cwd, 'eslint.config.mjs', eslintContent, force, preset)];
  }
  if (framework === 'elysia') {
    return [planEslintConfig(cwd, 'eslint.config.mjs', eslintContent, force, preset)];
  }
  const genericTarget = fileExists(cwd, 'eslint.config.js')
    ? 'eslint.config.js'
    : 'eslint.config.mjs';
  return [planFile(cwd, genericTarget, eslintContent, force, getGenericEslintSnippet(preset))];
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

const planAiRules = (
  cwd: string,
  options: CliOptions
): {
  actions: AiRuleFileAction[];
  tools: AiToolId[];
  source: AiToolsSource | 'skipped';
} => {
  if (options.skipAiRules) {
    return { actions: [], tools: [], source: 'skipped' };
  }
  return planAiRuleActions(cwd, {
    force: options.force,
    tools: options.aiTools,
    preset: options.preset
  });
};

/** Computes the full non-destructive or forced initialization plan. */
export const buildInitPlan = (cwd: string, pkg: PackageJson, options: CliOptions): InitPlan => {
  const framework = resolveFramework(cwd, pkg);
  const packageManager = detectPackageManager(cwd);
  const preset = options.preset ?? 'recommended';
  const additionalDevDeps = EXTRA_DEPS_BY_FRAMEWORK[framework];
  const missingDeps = options.skipInstall ? [] : getMissingDeps(pkg, additionalDevDeps);
  const aiRulePlan = planAiRules(cwd, { ...options, preset });

  return {
    framework,
    frameworkLabel: FRAMEWORK_LABELS[framework],
    packageManager,
    preset,
    files: planFrameworkFiles(cwd, framework, options.force, preset),
    legacyRemovals: planLegacyRemovals(cwd, options.force),
    scripts: planScripts(pkg, framework, packageManager, options.force),
    aiRules: aiRulePlan.actions,
    selectedAiTools: aiRulePlan.tools,
    aiToolsSource: aiRulePlan.source,
    additionalDevDeps,
    missingDeps,
    installCommand: formatInstallCommand(packageManager, missingDeps)
  };
};
