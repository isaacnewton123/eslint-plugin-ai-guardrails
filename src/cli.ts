#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import * as readline from 'node:readline';

import { c } from './cli/colors';
import { TPLS } from './cli/templates';
import {
  type PackageJson,
  readJson,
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

  const answer = await new Promise<string>((resolve) =>
    rl.question(
      c.yellow(
        '⚠️ WARNING: This will overwrite your existing configs to match AI-Guardrails standards. Proceed? (y/n): '
      ),
      resolve
    )
  );
  rl.close();

  const normalized = answer.toLowerCase();
  return normalized === 'y' || normalized === 'yes';
};

const updatePackageScripts = (
  packageJsonPath: string,
  pkg: PackageJson,
  scripts: Record<string, string>
): void => {
  pkg.scripts = { ...(pkg.scripts || {}), ...scripts };
  writeJson(packageJsonPath, pkg);
  console.log(c.green('Patching package.json... Done!'));
};

const removeLegacyEslint = (cwd: string): void => {
  LEGACY_ESLINT_FILES.forEach((f) => removeFileIfExists(path.join(cwd, f)));
};

const applyViteSetup = (
  cwd: string,
  packageJsonPath: string,
  pkg: PackageJson,
  pm: PackageManager
): void => {
  console.log(c.cyan('🛠️  Vite configuration detected. Applying Vite templates...'));

  writeText(path.join(cwd, 'vite.config.ts'), TPLS.vite.viteConfigTs);
  console.log(c.green('Patching vite.config.ts... Done!'));

  removeLegacyEslint(cwd);
  writeText(path.join(cwd, 'eslint.config.js'), TPLS.vite.eslintConfigJs);
  console.log(c.green('Patching eslint.config.js... Done!'));

  writeJson(path.join(cwd, 'tsconfig.app.json'), TPLS.vite.tsconfigAppJson);
  console.log(c.green('Patching tsconfig.app.json... Done!'));

  writeJson(path.join(cwd, 'tsconfig.node.json'), TPLS.vite.tsconfigNodeJson);
  console.log(c.green('Patching tsconfig.node.json... Done!'));

  writeText(path.join(cwd, 'tsconfig.json'), TPLS.vite.tsconfigJson);
  console.log(c.green('Patching tsconfig.json... Done!'));

  updatePackageScripts(packageJsonPath, pkg, TPLS.vite.packageScripts);
  ensureDeps(cwd, pkg, pm, [
    'vite-plugin-checker',
    'globals',
    'eslint-plugin-react-hooks',
    'eslint-plugin-react-refresh'
  ]);
};

const applyNextSetup = (
  cwd: string,
  packageJsonPath: string,
  pkg: PackageJson,
  pm: PackageManager
): void => {
  console.log(c.cyan('🛠️  Next.js configuration detected. Applying Next.js templates...'));

  removeLegacyEslint(cwd);
  writeText(path.join(cwd, 'eslint.config.mjs'), TPLS.nextjs.eslintConfigMjs);
  console.log(c.green('Patching eslint.config.mjs... Done!'));

  updatePackageScripts(packageJsonPath, pkg, TPLS.nextjs.packageScripts);
  ensureDeps(cwd, pkg, pm, [
    'globals',
    'eslint-plugin-react-hooks',
    'eslint-plugin-react-refresh'
  ]);
};

const applyElysiaSetup = (
  cwd: string,
  packageJsonPath: string,
  pkg: PackageJson,
  pm: PackageManager
): void => {
  console.log(c.cyan('🛠️  Elysia configuration detected. Applying Elysia templates...'));

  removeLegacyEslint(cwd);
  writeText(path.join(cwd, 'eslint.config.mjs'), TPLS.elysia.eslintConfigMjs);
  console.log(c.green('Patching eslint.config.mjs... Done!'));

  updatePackageScripts(packageJsonPath, pkg, TPLS.elysia.packageScripts);
  ensureDeps(cwd, pkg, pm);
};

const applyGenericSetup = (
  cwd: string,
  packageJsonPath: string,
  pkg: PackageJson,
  pm: PackageManager
): void => {
  console.log(c.cyan('🛠️  Generic/NestJS configuration detected. Applying base templates...'));

  const configPath = fileExists(path.join(cwd, 'eslint.config.js'))
    ? 'eslint.config.js'
    : 'eslint.config.mjs';
  if (!fileExists(path.join(cwd, configPath))) {
    writeText(path.join(cwd, configPath), TPLS.elysia.eslintConfigMjs);
  } else {
    const content = fs.readFileSync(path.join(cwd, configPath), 'utf8');
    if (!content.includes('eslint-plugin-ai-guardrails')) {
      writeText(path.join(cwd, configPath), content + TPLS.generic.eslintConfigAppend);
    }
  }
  console.log(c.green(`Patching ${configPath}... Done!`));

  updatePackageScripts(packageJsonPath, pkg, {
    lint: 'eslint .',
    typecheck: 'tsc --noEmit'
  });
  ensureDeps(cwd, pkg, pm);
};

const runInit = async (cwd: string) => {
  const packageJsonPath = path.join(cwd, 'package.json');
  if (!fileExists(packageJsonPath)) {
    console.error(c.red('❌ package.json not found. Please run this command in the root of your Node.js project.'));
    process.exit(1);
  }

  console.log(c.magenta(c.bold(`\n🚀 AI-Guardrails Init - Let's clean up your code vibe!\n`)));

  const confirmed = await confirmOverwrite();
  if (!confirmed) {
    console.log(c.cyan('Operation cancelled. Your vibe remains untouched. 😎'));
    process.exit(0);
  }

  const pkg = readJson<PackageJson>(packageJsonPath);
  if (!pkg) {
    console.error(c.red('❌ Failed to parse package.json.'));
    process.exit(1);
  }

  const detected = detectProject(cwd, pkg);
  const pm = detectPackageManager(cwd);

  if (detected.isVite) {
    applyViteSetup(cwd, packageJsonPath, pkg, pm);
  } else if (detected.isNext) {
    applyNextSetup(cwd, packageJsonPath, pkg, pm);
  } else if (detected.isElysia) {
    applyElysiaSetup(cwd, packageJsonPath, pkg, pm);
  } else {
    applyGenericSetup(cwd, packageJsonPath, pkg, pm);
  }

  generateAiRules(cwd);

  console.log(c.magenta(c.bold(`\n✨ Setup Complete! Your project is now AI-safe.\nPowered by @isaacnewton123\n`)));
};

const [, , cmd] = process.argv;

if (cmd === 'init') {
  runInit(process.cwd()).catch(err => {
    console.error(c.red(err.message));
    process.exit(1);
  });
} else {
  console.log(c.yellow(`Usage: npx eslint-plugin-ai-guardrails init`));
}
