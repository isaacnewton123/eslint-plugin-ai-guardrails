import { c } from './colors';
import type { CliOptions } from './options';
import type { FileAction, InitPlan, SyncPlan } from './planner';
import { ESLINT_FLAT_CONFIG_FILES } from './profile';
import { getFrameworkBuildHint } from './templates';

const ESLINT_CONFIG_SET = new Set<string>(ESLINT_FLAT_CONFIG_FILES);

const logFileActions = (label: string, actions: FileAction[]): void => {
  if (actions.length === 0) return;
  console.log(c.bold(label));
  for (const item of actions) {
    if (item.action === 'create') {
      console.log(c.green(`  + create ${item.path}`));
    } else if (item.action === 'merge') {
      console.log(c.yellow(`  ~ merge ${item.path} (backup: ${item.backupPath})`));
    } else if (item.action === 'overwrite') {
      console.log(c.yellow(`  ~ overwrite ${item.path} (backup: ${item.backupPath})`));
    } else {
      const reason = item.skipReason ?? 'exists; preserved';
      console.log(c.cyan(`  - skip ${item.path} (${reason})`));
    }
  }
};

const logScriptActions = (plan: InitPlan): void => {
  if (plan.scripts.length === 0) return;
  console.log(c.bold('package.json scripts:'));
  for (const item of plan.scripts) {
    if (item.action === 'add') {
      console.log(c.green(`  + add "${item.key}": "${item.value}"`));
    } else if (item.action === 'overwrite') {
      console.log(
        c.yellow(`  ~ overwrite "${item.key}": "${item.value}" (backup: package.json.bak)`)
      );
    } else {
      console.log(c.cyan(`  - skip "${item.key}" (exists; preserved)`));
    }
  }
};

const logLegacyActions = (plan: InitPlan): void => {
  if (plan.legacyRemovals.length === 0) return;
  console.log(c.bold('Legacy ESLint configs:'));
  for (const item of plan.legacyRemovals) {
    if (item.action === 'remove') {
      console.log(c.yellow(`  x remove ${item.path} (backup: ${item.backupPath})`));
    } else {
      console.log(c.cyan(`  - preserve ${item.path} (pass --force to back up and remove)`));
    }
  }
};

const logDepsAction = (plan: InitPlan, options: CliOptions): void => {
  console.log(c.bold('Dependencies:'));
  if (options.skipInstall) {
    console.log(c.cyan('  - skip install (--skip-install)'));
  } else if (plan.installCommand) {
    console.log(c.green(`  + install: ${plan.installCommand}`));
    if (plan.missingDeps.includes('jiti')) {
      console.log(
        c.cyan('    (includes jiti for TypeScript ESLint config support on Node.js < 24.3.0)')
      );
    }
  } else {
    console.log(c.cyan('  - all required devDependencies already present'));
  }
};

/** Returns true when a skipped ESLint config still needs manual setup. */
export const hasPendingManualEslintSetup = (plan: InitPlan): boolean =>
  plan.files.some(
    (item) =>
      ESLINT_CONFIG_SET.has(item.path) &&
      item.action === 'skip' &&
      item.skipReason !== 'already configured'
  );

/** Prints a colorized summary of detected settings and planned CLI actions. */
export const printPlanSummary = (plan: InitPlan, options: CliOptions): void => {
  const mode = options.dryRun ? 'dry-run' : options.force ? 'force' : 'safe (non-destructive)';
  console.log(c.cyan(`Detected framework: ${plan.frameworkLabel}`));
  console.log(c.cyan(`Detected package manager: ${plan.packageManager}`));
  console.log(c.cyan(`ESLint config: ${plan.configFile} (${plan.configFormat})`));
  console.log(c.cyan(`Preset: ${plan.preset}`));
  console.log(c.cyan(`Mode: ${mode}\n`));

  logFileActions('Config files:', plan.files);
  if (plan.supersededConfigRemovals.length > 0) {
    console.log(c.bold('Superseded ESLint configs:'));
    for (const item of plan.supersededConfigRemovals) {
      console.log(c.yellow(`  x remove ${item.path} (backup: ${item.backupPath})`));
    }
  }
  logLegacyActions(plan);
  logScriptActions(plan);

  if (options.skipAiRules) {
    console.log(c.bold('AI assistant rules:'));
    console.log(c.cyan('  - skip AI rule files (--skip-ai-rules)'));
  } else {
    logFileActions('AI assistant rules:', plan.aiRules);
    if (plan.aiToolsSource === 'fallback') {
      console.log(
        c.cyan(
          '  (No AI tool markers detected; defaulting to AGENTS.md. Use --ai-tools <list> to opt into claude, copilot, cursor, windsurf, kiro, or all.)'
        )
      );
    }
  }

  logDepsAction(plan, options);
  console.log('');
};

/** Prints follow-up manual integration snippets for skipped existing files. */
export const printManualHints = (plan: InitPlan): void => {
  const skippedFiles = plan.files.filter(
    (f) => f.action === 'skip' && f.skipReason !== 'already configured'
  );
  const skippedScripts = plan.scripts.filter((s) => s.action === 'skip');
  const preservedLegacy = plan.legacyRemovals.filter((r) => r.action === 'skip');
  const buildHint = getFrameworkBuildHint(plan.framework, plan.packageManager);

  if (
    skippedFiles.length === 0 &&
    skippedScripts.length === 0 &&
    preservedLegacy.length === 0 &&
    !buildHint
  ) {
    return;
  }

  console.log(c.yellow('\n📋 Manual integration next steps (existing files were preserved):'));

  for (const file of skippedFiles) {
    console.log(c.bold(`\n• ${file.path}:`));
    if (file.manualHint) {
      console.log(file.manualHint.trimEnd());
    } else {
      console.log(
        `  Review and merge recommended settings, or re-run with --force (creates ${file.path}.bak).`
      );
    }
  }

  if (preservedLegacy.length > 0) {
    const names = preservedLegacy.map((item) => item.path).join(', ');
    console.log(c.bold(`\n• Legacy config(s) preserved (${names}):`));
    console.log(
      '  ESLint v9 flat config ignores .eslintrc*. Remove them after migrating or re-run with --force.'
    );
  }

  if (skippedScripts.length > 0) {
    console.log(c.bold('\n• Skipped package.json scripts (merge manually if desired):'));
    for (const script of skippedScripts) {
      console.log(`  "${script.key}": "${script.value}"`);
    }
  }

  if (buildHint) {
    console.log(c.bold('\n• Optional CI/build gating in package.json:'));
    console.log(`  ${buildHint}`);
  }
};

/** Prints the plan summary and any preset mismatch hint for `sync`. */
export const printSyncPlanSummary = (plan: SyncPlan, options: CliOptions): void => {
  const mode = options.dryRun ? 'dry-run' : options.force ? 'force' : 'safe (non-destructive)';
  console.log(c.cyan(`Preset: ${plan.preset}`));
  console.log(c.cyan(`Mode: ${mode}\n`));
  logFileActions('AI assistant rules:', plan.aiRules);
  if (plan.aiToolsSource === 'fallback') {
    console.log(
      c.cyan(
        '  (No AI tool markers detected; defaulting to AGENTS.md. Use --ai-tools <list> to opt into claude, copilot, cursor, windsurf, kiro, or all.)'
      )
    );
  }
  console.log('');
};

/** Prints a manual hint when synced AI rules differ from the ESLint preset. */
export const printSyncPresetHint = (plan: SyncPlan): void => {
  if (plan.eslintConfigPath && plan.eslintConfigPreset && plan.eslintConfigPreset !== plan.preset) {
    console.log(
      c.yellow(
        `\n⚠️  ${plan.eslintConfigPath} currently uses "${plan.eslintConfigPreset}" while AI rules were synced to "${plan.preset}". Update aiGuardrails.flatConfigs.${plan.preset} in ${plan.eslintConfigPath} to keep lint rules aligned.`
      )
    );
  }
};
