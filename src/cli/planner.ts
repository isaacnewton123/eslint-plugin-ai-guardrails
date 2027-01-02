import type { PresetName } from '../configs/presets';
import {
  type AiRuleFileAction,
  type AiToolId,
  type AiToolsSource,
  planAiRuleActions
} from './ai-rules';
import { detectConfiguredPreset } from './eslint-config-merge';
import type { CliOptions } from './options';
import { computeAdditionalDevDeps, planEslintConfig } from './planner-eslint';
import { type EslintFlatConfigFile, type ProjectProfile, detectProjectProfile } from './profile';
import { type ConfigSyntax, type Framework, getFrameworkScripts, TPLS } from './templates';
import {
  type PackageJson,
  type PackageManager,
  detectPackageManager,
  fileExists,
  formatInstallCommand,
  getMissingDeps,
  readText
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

/** Planned create, merge, overwrite, or skip operation for a workspace file. */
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
  configFile: EslintFlatConfigFile;
  configFormat: ConfigSyntax;
  files: FileAction[];
  supersededConfigRemovals: RemoveAction[];
  legacyRemovals: RemoveAction[];
  scripts: ScriptAction[];
  aiRules: AiRuleFileAction[];
  selectedAiTools: AiToolId[];
  aiToolsSource: AiToolsSource | 'skipped';
  additionalDevDeps: string[];
  missingDeps: string[];
  installCommand: string | null;
};

/** Complete dry-run/execution plan for the day-2 `sync` command. */
export type SyncPlan = {
  preset: PresetName;
  aiRules: AiRuleFileAction[];
  selectedAiTools: AiToolId[];
  aiToolsSource: AiToolsSource;
  eslintConfigPath: EslintFlatConfigFile | null;
  eslintConfigPreset: PresetName | null;
};

const FRAMEWORK_LABELS: Record<Framework, string> = {
  vite: 'Vite',
  nextjs: 'Next.js',
  elysia: 'Elysia',
  generic: 'Generic'
};

const resolveFramework = (profile: ProjectProfile, override?: Framework): Framework => {
  if (override) return override;
  if (profile.isNext) return 'nextjs';
  if (profile.isVite) return 'vite';
  if (profile.isElysia) return 'elysia';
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
  if (!exists) return { path: targetPath, action: 'create', content };
  if (force) {
    return { path: targetPath, action: 'overwrite', content, backupPath: `${targetPath}.bak` };
  }
  return { path: targetPath, action: 'skip', content, manualHint };
};

const VITE_CHECKER_HINT = `// Add vite-plugin-checker in vite.config.ts:
checker({
  typescript: { tsconfigPath: './tsconfig.app.json' },
  eslint: { lintCommand: 'eslint "./src/**/*.{ts,tsx}" --max-warnings 0', useFlatConfig: true },
})`;

const shouldScaffoldViteProject = (profile: ProjectProfile, force: boolean): boolean => {
  if (!profile.hasReact) return false;
  if (force) return true;
  return profile.existingViteConfig === null && !profile.hasTsConfig;
};

const buildPlannedFiles = (
  cwd: string,
  eslintAction: FileAction,
  scaffoldVite: boolean,
  force: boolean
): FileAction[] => {
  if (!scaffoldVite) return [eslintAction];
  return [
    planFile(cwd, 'vite.config.ts', TPLS.vite.viteConfigTs, force, VITE_CHECKER_HINT),
    eslintAction,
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
    if (current === undefined) return { key, value, action: 'add' };
    if (force) return { key, value, action: 'overwrite', existingValue: current };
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
export const buildInitPlan = (
  cwd: string,
  pkg: PackageJson,
  options: CliOptions,
  runtime: { nodeVersion?: string } = {}
): InitPlan => {
  const profile = detectProjectProfile(cwd, pkg);
  const framework = resolveFramework(profile, options.framework);
  const packageManager = detectPackageManager(cwd);
  const preset = options.preset ?? 'recommended';
  const scaffoldVite = framework === 'vite' && shouldScaffoldViteProject(profile, options.force);
  const hasSplitTsConfig =
    scaffoldVite ||
    (framework === 'vite' &&
      fileExists(cwd, 'tsconfig.app.json') &&
      fileExists(cwd, 'tsconfig.node.json'));

  const eslintPlan = planEslintConfig(cwd, framework, profile, {
    force: options.force,
    preset,
    configFormat: options.configFormat,
    hasSplitTsConfig
  });
  const additionalDevDeps = computeAdditionalDevDeps(framework, profile, {
    scaffoldVite,
    configFile: eslintPlan.targetFile,
    nodeVersion: runtime.nodeVersion
  });
  const missingDeps = options.skipInstall ? [] : getMissingDeps(pkg, additionalDevDeps);
  const aiRulePlan = planAiRules(cwd, { ...options, preset });

  return {
    framework,
    frameworkLabel: FRAMEWORK_LABELS[framework],
    packageManager,
    preset,
    configFile: eslintPlan.targetFile,
    configFormat: eslintPlan.syntax,
    files: buildPlannedFiles(cwd, eslintPlan.action, scaffoldVite, options.force),
    supersededConfigRemovals: eslintPlan.supersededRemovals,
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

/** Computes the day-2 plan for syncing AI rule files to a preset. */
export const buildSyncPlan = (cwd: string, pkg: PackageJson, options: CliOptions): SyncPlan => {
  const preset = options.preset ?? 'recommended';
  const aiRulePlan = planAiRuleActions(cwd, {
    force: options.force,
    tools: options.aiTools,
    preset
  });
  const profile = detectProjectProfile(cwd, pkg);
  const eslintConfigPath = profile.existingEslintConfig;
  const eslintConfigPreset = eslintConfigPath
    ? detectConfiguredPreset(readText(cwd, eslintConfigPath))
    : null;

  return {
    preset,
    aiRules: aiRulePlan.actions,
    selectedAiTools: aiRulePlan.tools,
    aiToolsSource: aiRulePlan.source,
    eslintConfigPath,
    eslintConfigPreset
  };
};
