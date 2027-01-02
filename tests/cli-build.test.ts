import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '..');
const cliPath = path.join(repoRoot, 'dist', 'cli.js');

describe('built CLI binary', () => {
  beforeAll(() => {
    const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
    execFileSync(process.execPath, [tscBin, '-p', 'tsconfig.json'], {
      cwd: repoRoot
    });
    execFileSync(process.execPath, [path.join(repoRoot, 'scripts', 'postbuild-cli.js')], {
      cwd: repoRoot
    });
  }, 30000);

  it('starts with an LF shebang and has no duplicate shebang', () => {
    expect(fs.existsSync(cliPath)).toBe(true);
    const contents = fs.readFileSync(cliPath, 'utf8');
    expect(contents.startsWith('#!/usr/bin/env node\n')).toBe(true);
    expect(contents.startsWith('#!/usr/bin/env node\r\n')).toBe(false);
    expect(contents.startsWith('#!/usr/bin/env node\n#!/usr/bin/env node')).toBe(false);
  });

  it('has executable permissions on POSIX', () => {
    if (process.platform === 'win32') {
      return;
    }
    const mode = fs.statSync(cliPath).mode;
    expect(mode & 0o111).not.toBe(0);
  });

  it('executes cleanly and exits 1 with package.json error in an empty temp dir', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-guardrails-cli-test-'));
    try {
      const result =
        process.platform === 'win32'
          ? spawnSync(process.execPath, [cliPath, 'init'], {
              cwd: tmpDir,
              encoding: 'utf8'
            })
          : spawnSync(cliPath, ['init'], { cwd: tmpDir, encoding: 'utf8' });

      expect(result.error).toBeUndefined();
      expect(result.status).toBe(1);
      expect(`${result.stderr}${result.stdout}`).toContain('package.json not found');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('cancels cleanly and exits 0 when user answers n to init prompt', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-guardrails-cli-cancel-'));
    try {
      fs.writeFileSync(
        path.join(tmpDir, 'package.json'),
        JSON.stringify({ name: 'test-cancel', version: '1.0.0' }, null, 2),
        'utf8'
      );

      const result =
        process.platform === 'win32'
          ? spawnSync(process.execPath, [cliPath, 'init'], {
              cwd: tmpDir,
              input: 'n\n',
              encoding: 'utf8'
            })
          : spawnSync(cliPath, ['init'], {
              cwd: tmpDir,
              input: 'n\n',
              encoding: 'utf8'
            });

      expect(result.error).toBeUndefined();
      expect(result.status).toBe(0);
      expect(result.stdout).toContain('Operation cancelled');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('refuses to follow symlinks outside cwd during init and leaves canary files untouched', () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-guardrails-cli-symlink-'));
    const outsideDir = path.join(rootDir, 'outside');
    const workspaceDir = path.join(rootDir, 'workspace');
    const outsideRulesDir = path.join(outsideDir, 'rules_dir');

    try {
      fs.mkdirSync(outsideRulesDir, { recursive: true });
      fs.mkdirSync(path.join(workspaceDir, '.windsurf'), { recursive: true });

      const canaryPkg = path.join(outsideDir, 'canary-package.json');
      const canaryEslint = path.join(outsideDir, 'canary-eslint.txt');
      fs.writeFileSync(canaryPkg, '{"name":"canary"}\n', 'utf8');
      fs.writeFileSync(canaryEslint, 'CANARY_ESLINT\n', 'utf8');

      fs.symlinkSync(canaryPkg, path.join(workspaceDir, 'package.json'));
      fs.symlinkSync(canaryEslint, path.join(workspaceDir, 'eslint.config.mjs'));
      fs.symlinkSync(outsideRulesDir, path.join(workspaceDir, '.windsurf', 'rules'));

      const result =
        process.platform === 'win32'
          ? spawnSync(process.execPath, [cliPath, 'init'], {
              cwd: workspaceDir,
              input: 'y\n',
              encoding: 'utf8'
            })
          : spawnSync(cliPath, ['init'], {
              cwd: workspaceDir,
              input: 'y\n',
              encoding: 'utf8'
            });

      expect(result.error).toBeUndefined();
      expect(result.status).toBe(1);
      expect(`${result.stderr}${result.stdout}`).toMatch(/symbolic link/i);
      expect(fs.readFileSync(canaryPkg, 'utf8')).toBe('{"name":"canary"}\n');
      expect(fs.readFileSync(canaryEslint, 'utf8')).toBe('CANARY_ESLINT\n');
      expect(fs.existsSync(path.join(outsideRulesDir, 'ai-guardrails.md'))).toBe(false);
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
