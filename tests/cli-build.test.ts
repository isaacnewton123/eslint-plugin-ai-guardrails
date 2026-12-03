import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '..');
const cliPath = path.join(repoRoot, 'dist', 'cli.js');

describe('built CLI binary', () => {
  beforeAll(() => {
    const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
    execFileSync(process.execPath, [tscBin, '-p', 'tsconfig.json'], { cwd: repoRoot });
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
          ? spawnSync(process.execPath, [cliPath, 'init'], { cwd: tmpDir, encoding: 'utf8' })
          : spawnSync(cliPath, ['init'], { cwd: tmpDir, encoding: 'utf8' });

      expect(result.error).toBeUndefined();
      expect(result.status).toBe(1);
      expect(`${result.stderr}${result.stdout}`).toContain('package.json not found');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
