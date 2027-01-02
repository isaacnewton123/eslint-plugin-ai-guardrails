#!/usr/bin/env node

import * as readline from 'node:readline/promises';

import { c } from './cli/colors';
import { executeInitPlan } from './cli/executor';
import { type CliOptions, formatUsage, parseCliArgs } from './cli/options';
import { buildInitPlan } from './cli/planner';
import { printManualHints, printPlanSummary } from './cli/reporter';
import { type PackageJson, fileExists, readJson } from './cli/utils';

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

/** Runs the interactive or scripted `init` workflow inside a project root. */
export const runInit = async (cwd: string, options: CliOptions): Promise<void> => {
  if (!fileExists(cwd, 'package.json')) {
    console.error(
      c.red(
        '❌ package.json not found. Please run this command in the root of your Node.js project.'
      )
    );
    process.exit(1);
  }

  const pkg = readJson<PackageJson>(cwd, 'package.json');
  if (!pkg) {
    console.error(c.red('❌ Failed to parse package.json.'));
    process.exit(1);
  }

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
    const result = await confirmProceed(buildPromptMessage(options.force));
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
  }

  executeInitPlan(cwd, pkg, plan, options);
  console.log(
    c.magenta(
      c.bold(`\n✨ Setup Complete! Your project is now AI-safe.\nPowered by @isaacnewton123\n`)
    )
  );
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

  if (parsed.command === 'init') {
    await runInit(process.cwd(), parsed.options);
    return;
  }

  console.log(c.yellow(formatUsage()));
  if (parsed.command) {
    process.exit(1);
  }
};

if (require.main === module) {
  main().catch((err) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(c.red(message));
    process.exit(1);
  });
}
