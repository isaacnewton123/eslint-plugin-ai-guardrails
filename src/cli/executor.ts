import { applyAiRuleActions } from './ai-rules';
import { c } from './colors';
import type { CliOptions } from './options';
import type { FileAction, InitPlan, RemoveAction } from './planner';
import { printManualHints } from './reporter';
import {
  type InstallResult,
  type PackageJson,
  backupFile,
  ensureDeps,
  probePackageManager,
  removeFileIfExists,
  writeJson,
  writeText
} from './utils';

/** Result returned after executing an initialization plan. */
export type ExecutionResult =
  | { ok: true; installResult: InstallResult }
  | {
      ok: false;
      stage: 'preflight' | 'install';
      errorMessage: string;
      command?: string;
      exitCode: number;
    };

const applyFileActions = (cwd: string, actions: FileAction[]): void => {
  for (const item of actions) {
    if (item.action === 'skip') {
      const reason = item.skipReason ? ` (${item.skipReason})` : '';
      console.log(c.yellow(`⏭️  Skipped existing ${item.path}${reason}`));
      continue;
    }
    if (item.action === 'overwrite' || item.action === 'merge') {
      const backupPath = backupFile(cwd, item.path);
      if (backupPath) {
        console.log(c.cyan(`💾 Backed up ${item.path} -> ${backupPath}`));
      }
    }
    writeText(cwd, item.path, item.content);
    const verb =
      item.action === 'create' ? 'Created' : item.action === 'merge' ? 'Merged' : 'Updated';
    console.log(c.green(`${verb} ${item.path}... Done!`));
  }
};

const applyRemovals = (cwd: string, removals: RemoveAction[], label: string): void => {
  for (const item of removals) {
    if (item.action === 'skip') {
      console.log(c.yellow(`⏭️  Preserved ${label} ${item.path}`));
      continue;
    }
    const backupPath = backupFile(cwd, item.path);
    if (backupPath) {
      console.log(c.cyan(`💾 Backed up ${item.path} -> ${backupPath}`));
    }
    removeFileIfExists(cwd, item.path);
    console.log(c.green(`Removed ${label} ${item.path}`));
  }
};

const applyScriptActions = (cwd: string, pkg: PackageJson, plan: InitPlan): void => {
  const toApply = plan.scripts.filter((s) => s.action !== 'skip');
  const skipped = plan.scripts.filter((s) => s.action === 'skip');

  for (const item of skipped) {
    console.log(c.yellow(`⏭️  Skipped existing script "${item.key}"`));
  }

  if (toApply.length === 0) return;

  const hasOverwrite = toApply.some((s) => s.action === 'overwrite');
  if (hasOverwrite) {
    const backupPath = backupFile(cwd, 'package.json');
    if (backupPath) {
      console.log(c.cyan(`💾 Backed up package.json -> ${backupPath}`));
    }
  }

  const nextScripts: Record<string, string> = { ...(pkg.scripts ?? {}) };
  for (const item of toApply) {
    nextScripts[item.key] = item.value;
  }
  pkg.scripts = nextScripts;
  writeJson(cwd, 'package.json', pkg);
  console.log(c.green('Patching package.json... Done!'));
};

/** Applies planned config files, scripts, AI rules, and package installs. */
export const executeInitPlan = (
  cwd: string,
  pkg: PackageJson,
  plan: InitPlan,
  options: CliOptions
): ExecutionResult => {
  if (!options.skipInstall && plan.missingDeps.length > 0) {
    const probe = probePackageManager(plan.packageManager, cwd);
    if (!probe.ok) {
      return {
        ok: false,
        stage: 'preflight',
        errorMessage: `Package manager "${plan.packageManager}" is not available: ${probe.error}`,
        command: plan.installCommand ?? undefined,
        exitCode: 1
      };
    }
  }

  console.log(c.cyan(`🛠️  ${plan.frameworkLabel} configuration detected. Applying setup...`));

  applyFileActions(cwd, plan.files);
  applyRemovals(cwd, plan.supersededConfigRemovals, 'superseded config');
  applyRemovals(cwd, plan.legacyRemovals, 'legacy config');
  applyScriptActions(cwd, pkg, plan);

  if (!options.skipAiRules) {
    applyAiRuleActions(cwd, plan.aiRules);
  } else {
    console.log(c.cyan('⏭️  Skipping AI assistant rules (--skip-ai-rules)'));
  }

  let installResult: InstallResult = { ok: true, skipped: true };
  if (!options.skipInstall) {
    installResult = ensureDeps(cwd, pkg, plan.packageManager, plan.additionalDevDeps);
  } else {
    console.log(c.cyan('⏭️  Skipping dependency installation (--skip-install)'));
  }

  printManualHints(plan);

  if (!installResult.ok) {
    return {
      ok: false,
      stage: 'install',
      errorMessage: installResult.errorMessage ?? 'Dependency installation failed',
      command: installResult.command,
      exitCode: installResult.exitCode
    };
  }

  return { ok: true, installResult };
};
