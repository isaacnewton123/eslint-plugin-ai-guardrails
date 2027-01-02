#!/usr/bin/env node

import * as readline from 'node:readline/promises';

import { c } from './cli/colors';
import { TPLS } from './cli/templates';
import {
  type PackageJson,
  readJson,
  readText,
  writeJson,
  writeText,
  fileExists,
  removeFileIfExists,
  detectProject,
  detectPackageManager,
  ensureDeps
} from './cli/utils';
import { generateAiRules } from './cli/ai-rules';

type PackageManager = ReturnType<typeof detectPackageManager>;

const LEGACY_ESLINT_FILES = [
  '.eslintrc',
  '.eslintrc.json',
  '.eslintrc.js',
  '.eslintrc.cjs',
  '.eslintrc.yaml',
  '.eslintrc.yml'
];

const confirmOverwrite = async (): Promise<boolean> => {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  let answer: string;
  try {
    answer = await rl.question(
      c.yellow(
        '⚠️ WARNING: This will overwrite your existing configs to match AI-Guardrails standards. Proceed? (y/n): '
      )
    );
  } finally {
    rl.close();
  }

  const normalized = answer.toLowerCase();
  return normalized === 'y' || normalized === 'yes';
};

const updatePackageScripts = (
  cwd: string,
  pkg: PackageJson,
  scripts: Record<string, string>
): void => {
  pkg.scripts = { ...(pkg.scripts || {}), ...scripts };
  writeJson(cwd, 'package.json', pkg);
  console.log(c.green('Patching package.json... Done!'));
};

const removeLegacyEslint = (cwd: string): void => {
  LEGACY_ESLINT_FILES.forEach((f) => removeFileIfExists(cwd, f));
};

const applyViteSetup = (cwd: string, pkg: PackageJson, pm: PackageManager): void => {
  console.log(c.cyan('🛠️  Vite configuration detected. Applying Vite templates...'));

  writeText(cwd, 'vite.config.ts', TPLS.vite.viteConfigTs);
  console.log(c.green('Patching vite.config.ts... Done!'));

  removeLegacyEslint(cwd);
  writeText(cwd, 'eslint.config.js', TPLS.vite.eslintConfigJs);
  console.log(c.green('Patching eslint.config.js... Done!'));

  writeJson(cwd, 'tsconfig.app.json', TPLS.vite.tsconfigAppJson);
  console.log(c.green('Patching tsconfig.app.json... Done!'));

  writeJson(cwd, 'tsconfig.node.json', TPLS.vite.tsconfigNodeJson);
  console.log(c.green('Patching tsconfig.node.json... Done!'));

  writeText(cwd, 'tsconfig.json', TPLS.vite.tsconfigJson);
  console.log(c.green('Patching tsconfig.json... Done!'));

  updatePackageScripts(cwd, pkg, TPLS.vite.packageScripts);
  ensureDeps(cwd, pkg, pm, [
    'vite-plugin-checker',
    'globals',
    'eslint-plugin-react-hooks',
    'eslint-plugin-react-refresh'
  ]);
};

const applyNextSetup = (cwd: string, pkg: PackageJson, pm: PackageManager): void => {
  console.log(c.cyan('🛠️  Next.js configuration detected. Applying Next.js templates...'));

  removeLegacyEslint(cwd);
  writeText(cwd, 'eslint.config.mjs', TPLS.nextjs.eslintConfigMjs);
  console.log(c.green('Patching eslint.config.mjs... Done!'));

  updatePackageScripts(cwd, pkg, TPLS.nextjs.packageScripts);
  ensureDeps(cwd, pkg, pm, ['globals', 'eslint-plugin-react-hooks', 'eslint-plugin-react-refresh']);
};

const applyElysiaSetup = (cwd: string, pkg: PackageJson, pm: PackageManager): void => {
  console.log(c.cyan('🛠️  Elysia configuration detected. Applying Elysia templates...'));

  removeLegacyEslint(cwd);
  writeText(cwd, 'eslint.config.mjs', TPLS.elysia.eslintConfigMjs);
  console.log(c.green('Patching eslint.config.mjs... Done!'));

  updatePackageScripts(cwd, pkg, TPLS.elysia.packageScripts);
  ensureDeps(cwd, pkg, pm);
};

const applyGenericSetup = (cwd: string, pkg: PackageJson, pm: PackageManager): void => {
  console.log(c.cyan('🛠️  Generic/NestJS configuration detected. Applying base templates...'));

  const configPath = fileExists(cwd, 'eslint.config.js') ? 'eslint.config.js' : 'eslint.config.mjs';
  if (!fileExists(cwd, configPath)) {
    writeText(cwd, configPath, TPLS.elysia.eslintConfigMjs);
  } else {
    const content = readText(cwd, configPath);
    if (!content.includes('eslint-plugin-ai-guardrails')) {
      writeText(cwd, configPath, content + TPLS.generic.eslintConfigAppend);
    }
  }
  console.log(c.green(`Patching ${configPath}... Done!`));

  updatePackageScripts(cwd, pkg, {
    lint: 'eslint .',
    typecheck: 'tsc --noEmit'
  });
  ensureDeps(cwd, pkg, pm);
};

const runInit = async (cwd: string) => {
  if (!fileExists(cwd, 'package.json')) {
    console.error(
      c.red(
        '❌ package.json not found. Please run this command in the root of your Node.js project.'
      )
    );
    process.exit(1);
  }

  console.log(c.magenta(c.bold(`\n🚀 AI-Guardrails Init - Let's clean up your code vibe!\n`)));

  const confirmed = await confirmOverwrite();
  if (!confirmed) {
    console.log(c.cyan('Operation cancelled. Your vibe remains untouched. 😎'));
    process.exit(0);
  }

  const pkg = readJson<PackageJson>(cwd, 'package.json');
  if (!pkg) {
    console.error(c.red('❌ Failed to parse package.json.'));
    process.exit(1);
  }

  const detected = detectProject(cwd, pkg);
  const pm = detectPackageManager(cwd);

  if (detected.isVite) {
    applyViteSetup(cwd, pkg, pm);
  } else if (detected.isNext) {
    applyNextSetup(cwd, pkg, pm);
  } else if (detected.isElysia) {
    applyElysiaSetup(cwd, pkg, pm);
  } else {
    applyGenericSetup(cwd, pkg, pm);
  }

  generateAiRules(cwd);

  console.log(
    c.magenta(
      c.bold(`\n✨ Setup Complete! Your project is now AI-safe.\nPowered by @isaacnewton123\n`)
    )
  );
};

const [, , cmd] = process.argv;

if (cmd === 'init') {
  runInit(process.cwd()).catch((err) => {
    console.error(c.red(err.message));
    process.exit(1);
  });
} else {
  console.log(c.yellow(`Usage: npx eslint-plugin-ai-guardrails init`));
}
