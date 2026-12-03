import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function resolveNpmCli() {
  const execPath = process.env.npm_execpath;
  if (execPath && execPath.endsWith('.js') && fs.existsSync(execPath)) {
    return execPath;
  }
  const bundledNpmCli = path.join(
    path.dirname(process.execPath),
    'node_modules',
    'npm',
    'bin',
    'npm-cli.js'
  );
  if (fs.existsSync(bundledNpmCli)) {
    return bundledNpmCli;
  }
  return null;
}

function runNpm(args, cwd) {
  const npmCli = resolveNpmCli();
  const result = npmCli
    ? spawnSync(process.execPath, [npmCli, ...args], {
        cwd,
        encoding: 'utf8',
        shell: false
      })
    : spawnSync('npm', args, {
        cwd,
        encoding: 'utf8',
        shell: process.platform === 'win32'
      });

  assert.equal(
    result.error,
    undefined,
    `npm ${args.join(' ')} failed to spawn: ${result.error?.message}`
  );
  assert.equal(
    result.status,
    0,
    `npm ${args.join(' ')} exited with ${result.status}.\nSTDOUT:\n${result.stdout}\nSTDERR:\n${result.stderr}`
  );
  return result;
}

function runInstalledBin(binName, fixtureDir) {
  if (process.platform === 'win32') {
    const relBin = `node_modules\\.bin\\${binName}.cmd`;
    assert.ok(
      fs.existsSync(path.join(fixtureDir, relBin)),
      `Expected installed Windows bin shim at ${relBin}`
    );
    return spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', relBin, 'init'], {
      cwd: fixtureDir,
      input: 'n\n',
      encoding: 'utf8',
      shell: false
    });
  }

  const binPath = path.join(fixtureDir, 'node_modules', '.bin', binName);
  assert.ok(fs.existsSync(binPath), `Expected installed POSIX bin at ${binPath}`);
  return spawnSync(binPath, ['init'], {
    cwd: fixtureDir,
    input: 'n\n',
    encoding: 'utf8',
    shell: false
  });
}

function main() {
  const rootTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-guardrails-smoke-'));
  const packDir = path.join(rootTmp, 'pack');
  const fixtureEslintDir = path.join(rootTmp, 'fixture-eslint');
  const fixtureCliDir = path.join(rootTmp, 'fixture-cli');

  fs.mkdirSync(packDir, { recursive: true });
  fs.mkdirSync(fixtureEslintDir, { recursive: true });
  fs.mkdirSync(fixtureCliDir, { recursive: true });

  try {
    console.log('1. Packing tarball into temporary directory...');
    runNpm(['pack', '--pack-destination', packDir], repoRoot);

    const tgzFiles = fs.readdirSync(packDir).filter((f) => f.endsWith('.tgz'));
    assert.equal(tgzFiles.length, 1, `Expected 1 .tgz file in ${packDir}, found ${tgzFiles.length}`);
    const tarballPath = path.join(packDir, tgzFiles[0]);
    console.log(`   Packed: ${tgzFiles[0]}`);

    console.log('2. Setting up ESLint flat-config fixture and installing tarball...');
    fs.writeFileSync(
      path.join(fixtureEslintDir, 'package.json'),
      JSON.stringify({ name: 'smoke-eslint-fixture', version: '1.0.0', private: true }, null, 2)
    );
    runNpm(
      [
        'install',
        '--no-audit',
        '--no-fund',
        '--save-dev',
        tarballPath,
        'eslint@^9',
        '@typescript-eslint/parser@^8',
        'typescript@^5'
      ],
      fixtureEslintDir
    );

    fs.writeFileSync(
      path.join(fixtureEslintDir, 'eslint.config.mjs'),
      [
        "import aiGuardrails from 'eslint-plugin-ai-guardrails';",
        '',
        'export default [',
        '  aiGuardrails.flatConfigs.recommended',
        '];',
        ''
      ].join('\n'),
      'utf8'
    );

    const bodyLines = Array.from({ length: 55 }, (_, i) => `  const v${i} = ${i};`);
    const sampleTs = [
      'export function oversizedFunction(): number {',
      ...bodyLines,
      '  return v0 + v54;',
      '}',
      ''
    ].join('\n');
    fs.writeFileSync(path.join(fixtureEslintDir, 'sample.ts'), sampleTs, 'utf8');

    console.log('3. Running ESLint on oversized TypeScript fixture...');
    const eslintBin = path.join(fixtureEslintDir, 'node_modules', 'eslint', 'bin', 'eslint.js');
    const eslintResult = spawnSync(process.execPath, [eslintBin, '--format', 'json', 'sample.ts'], {
      cwd: fixtureEslintDir,
      encoding: 'utf8',
      shell: false
    });

    assert.equal(
      eslintResult.error,
      undefined,
      `ESLint failed to spawn: ${eslintResult.error?.message}`
    );
    assert.equal(
      eslintResult.status,
      0,
      `Expected ESLint exit code 0 (warnings only), got ${eslintResult.status}.\nSTDOUT:\n${eslintResult.stdout}\nSTDERR:\n${eslintResult.stderr}`
    );

    const parsed = JSON.parse(eslintResult.stdout);
    assert.equal(parsed.length, 1, `Expected 1 linted file result, got ${parsed.length}`);
    const messages = parsed[0].messages;
    const fatalMessages = messages.filter((m) => m.fatal);
    assert.equal(
      fatalMessages.length,
      0,
      `Unexpected fatal parse/lint error: ${JSON.stringify(fatalMessages)}`
    );

    const maxFnWarning = messages.find(
      (m) => m.ruleId === 'ai-guardrails/max-function-lines' && m.severity === 1
    );
    assert.ok(
      maxFnWarning,
      `Expected warning from ai-guardrails/max-function-lines, got: ${JSON.stringify(messages)}`
    );
    console.log('   ESLint flat config smoke test passed (ai-guardrails/max-function-lines warning reported).');

    console.log('4. Installing tarball into clean CLI fixture and testing both bins...');
    fs.writeFileSync(
      path.join(fixtureCliDir, 'package.json'),
      JSON.stringify({ name: 'smoke-cli-fixture', version: '1.0.0', private: true }, null, 2)
    );
    runNpm(['install', '--no-audit', '--no-fund', '--save-dev', tarballPath], fixtureCliDir);

    // Note: src/cli.ts `init` has no non-interactive `--yes` flag (answering `y` triggers
    // `ensureDeps`, which attempts live package installation). Piping `n\n` verifies each
    // installed bin starts cleanly without permission or module-resolution errors, renders
    // the interactive confirmation prompt, handles cancellation, and exits 0.
    for (const binName of ['ai-guardrails', 'eslint-plugin-ai-guardrails']) {
      const binRes = runInstalledBin(binName, fixtureCliDir);
      assert.equal(
        binRes.error,
        undefined,
        `Bin "${binName}" failed to spawn: ${binRes.error?.message}`
      );
      assert.equal(
        binRes.status,
        0,
        `Bin "${binName} init" exited with ${binRes.status}.\nSTDOUT:\n${binRes.stdout}\nSTDERR:\n${binRes.stderr}`
      );
      const output = `${binRes.stdout}\n${binRes.stderr}`;
      assert.ok(
        output.includes('AI-Guardrails Init'),
        `Bin "${binName}" did not print init banner. Output:\n${output}`
      );
      assert.ok(
        output.includes('Proceed? (y/n)'),
        `Bin "${binName}" did not reach confirmation prompt. Output:\n${output}`
      );
      assert.ok(
        output.includes('Operation cancelled'),
        `Bin "${binName}" did not cleanly handle cancellation. Output:\n${output}`
      );
      console.log(`   CLI bin "${binName} init" smoke test passed.`);
    }

    console.log('All tarball smoke tests passed.');
  } finally {
    fs.rmSync(rootTmp, { recursive: true, force: true });
  }
}

try {
  main();
} catch (err) {
  console.error(`Tarball smoke test failed: ${err?.stack || err}`);
  process.exit(1);
}
