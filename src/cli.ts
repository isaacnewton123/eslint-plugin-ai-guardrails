#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import * as readline from 'node:readline/promises';

import { applyAiRuleActions } from './cli/ai-rules';
import { c } from './cli/colors';
import { executeInitPlan } from './cli/executor';
import { type CliOptions, formatUsage, parseCliArgs } from './cli/options';
import { buildInitPlan, buildSyncPlan } from './cli/planner';
import {
  hasPendingManualEslintSetup,
  printManualHints,
  printPlanSummary,
  printSyncPlanSummary,
  printSyncPresetHint
} from './cli/reporter';
import { type PackageJson, fileExists, readJsonStrict } from './cli/utils';

type ConfirmationResult = 'yes' | 'no' | 'eof';

const confirmProceed = async (promptText: string): Promise<ConfirmationResult> => {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  let answered = false;
  const onClose = new Promise<ConfirmationResult>((resolve) => {
    rl.once('close', () => {
      if (!answered) resolve('eof');
    });
  });

  try {
    const answerPromise = rl
      .question(promptText)
      .then((answer): ConfirmationResult => {
        answered = true;
        const normalized = answer.trim().toLowerCase();
        return normalized === 'y' || normalized === 'yes' ? 'yes' : 'no';
      })
      .catch((): ConfirmationResult => 'eof');

    return await Promise.race([answerPromise, onClose]);
  } finally {
    rl.close();
  }
};

const buildPromptMessage = (force: boolean): string =>
  force
    ? c.yellow(
        '⚠️ WARNING: --force will back up (.bak) and overwrite listed existing files. Proceed? (y/n): '
      )
    : c.yellow('Proceed? (y/n): ');

const getPackageVersion = (): string => {
  const pkgPath = path.resolve(__dirname, '..', 'package.json');
  const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
  return parsed.version ?? '0.0.0';
};

const loadProjectPackageJson = (cwd: string): PackageJson => {
  if (!fileExists(cwd, 'package.json')) {
    console.error(
      c.red(
        '❌ package.json not found. Please run this command in the root of your Node.js project.'
      )
    );
    process.exit(1);
  }

  try {
    return readJsonStrict<PackageJson>(cwd, 'package.json');
  } catch (err) {
    if (err instanceof SyntaxError) {
      console.error(c.red(`❌ Invalid JSON in package.json: ${err.message}`));
      process.exit(1);
    }
    throw err;
  }
};

const confirmOrExit = async (force: boolean): Promise<void> => {
  const result = await confirmProceed(buildPromptMessage(force));
  if (result === 'eof') {
    console.error(
      c.red(
        '\n❌ Non-interactive stdin detected without confirmation. Re-run with --yes or --dry-run.'
      )
    );
    console.error(formatUsage());
    process.exit(1);
  }
  if (result === 'no') {
    console.log(c.cyan('Operation cancelled. Your vibe remains untouched. 😎'));
    process.exit(0);
  }
};

/** Runs the interactive or scripted `init` workflow inside a project root. */
export const runInit = async (cwd: string, options: CliOptions): Promise<void> => {
  const pkg = loadProjectPackageJson(cwd);

  console.log(c.magenta(c.bold(`\n🚀 AI-Guardrails Init - Let's clean up your code vibe!\n`)));

  const plan = buildInitPlan(cwd, pkg, options);
  printPlanSummary(plan, options);

  if (options.dryRun) {
    printManualHints(plan);
    console.log(
      c.cyan('\n🔍 Dry run complete. No files were modified and no packages were installed.')
    );
    return;
  }

  if (!options.yes) {
    await confirmOrExit(options.force);
  }

  const execResult = executeInitPlan(cwd, pkg, plan, options);
  if (!execResult.ok) {
    console.error(c.red(`\n❌ ${execResult.errorMessage}`));
    if (execResult.stage === 'preflight') {
      console.error(
        c.yellow(
          `Install "${plan.packageManager}" or re-run with --skip-install to configure files without installing packages.`
        )
      );
    } else if (execResult.command) {
      console.error(c.yellow(`Retry manually with: ${execResult.command}`));
    }
    process.exit(execResult.exitCode);
  }

  if (hasPendingManualEslintSetup(plan)) {
    console.log(
      c.yellow(
        '\n⚠️  Setup partially complete. Manual ESLint config integration is still required before your project is AI-safe.\n'
      )
    );
    return;
  }

  console.log(
    c.magenta(
      c.bold(`\n✨ Setup Complete! Your project is now AI-safe.\nPowered by @isaacnewton123\n`)
    )
  );
};

/** Runs day-2 `sync` to update AI assistant rule files in place. */
export const runSync = async (cwd: string, options: CliOptions): Promise<void> => {
  const pkg = fileExists(cwd, 'package.json') ? loadProjectPackageJson(cwd) : {};

  console.log(c.magenta(c.bold(`\n🔄 AI-Guardrails Sync - Updating AI assistant rules...\n`)));

  const plan = buildSyncPlan(cwd, pkg, options);
  printSyncPlanSummary(plan, options);

  if (options.dryRun) {
    printSyncPresetHint(plan);
    console.log(c.cyan('\n🔍 Dry run complete. No files were modified.'));
    return;
  }

  if (!options.yes) {
    await confirmOrExit(options.force);
  }

  applyAiRuleActions(cwd, plan.aiRules);
  printSyncPresetHint(plan);
  console.log(c.magenta(c.bold('\n✨ AI assistant rules synced!\n')));
};

const main = async (): Promise<void> => {
  const parsed = parseCliArgs(process.argv.slice(2));

  if (parsed.error) {
    console.error(c.red(`❌ ${parsed.error}\n`));
    console.error(formatUsage());
    process.exit(1);
  }

  if (parsed.options.help) {
    console.log(formatUsage());
    return;
  }

  if (parsed.options.version) {
    console.log(getPackageVersion());
    return;
  }

  if (parsed.command === 'init') {
    await runInit(process.cwd(), parsed.options);
    return;
  }

  if (parsed.command === 'sync') {
    await runSync(process.cwd(), parsed.options);
    return;
  }

  if (parsed.command) {
    console.error(c.red(`❌ Unknown command: ${parsed.command}\n`));
    console.error(formatUsage());
    process.exit(1);
  }

  console.log(c.yellow(formatUsage()));
};

if (require.main === module) {
  main().catch((err) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(c.red(message));
    process.exit(1);
  });
}
