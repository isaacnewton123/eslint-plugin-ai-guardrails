import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { generateAiRules, VALID_AI_TOOLS } from '../src/cli/ai-rules';
import {
  fileExists,
  readJsonStrict,
  readText,
  removeFileIfExists,
  writeJson,
  writeText
} from '../src/cli/utils';

describe('CLI safe workspace file helpers', () => {
  let rootDir: string;
  let workspaceDir: string;
  let outsideDir: string;

  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-guardrails-safe-fs-'));
    workspaceDir = path.join(rootDir, 'workspace');
    outsideDir = path.join(rootDir, 'outside');
    fs.mkdirSync(workspaceDir, { recursive: true });
    fs.mkdirSync(outsideDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(rootDir, { recursive: true, force: true });
  });

  it('rejects direct file symlinks for package.json and eslint.config.mjs', () => {
    const canaryPkg = path.join(outsideDir, 'canary-package.json');
    const canaryEslint = path.join(outsideDir, 'canary-eslint.txt');
    fs.writeFileSync(canaryPkg, '{"name":"canary"}\n', 'utf8');
    fs.writeFileSync(canaryEslint, 'CANARY_ESLINT\n', 'utf8');

    fs.symlinkSync(canaryPkg, path.join(workspaceDir, 'package.json'));
    fs.symlinkSync(canaryEslint, path.join(workspaceDir, 'eslint.config.mjs'));

    expect(() => fileExists(workspaceDir, 'package.json')).toThrow(/symbolic link.*package\.json/i);
    expect(() => readJsonStrict(workspaceDir, 'package.json')).toThrow(
      /symbolic link.*package\.json/i
    );
    expect(() => writeJson(workspaceDir, 'package.json', { name: 'pwned' })).toThrow(
      /symbolic link.*package\.json/i
    );
    expect(() => readText(workspaceDir, 'eslint.config.mjs')).toThrow(
      /symbolic link.*eslint\.config\.mjs/i
    );
    expect(() => writeText(workspaceDir, 'eslint.config.mjs', 'pwned')).toThrow(
      /symbolic link.*eslint\.config\.mjs/i
    );
    expect(() => removeFileIfExists(workspaceDir, 'eslint.config.mjs')).toThrow(
      /symbolic link.*eslint\.config\.mjs/i
    );

    expect(fs.readFileSync(canaryPkg, 'utf8')).toBe('{"name":"canary"}\n');
    expect(fs.readFileSync(canaryEslint, 'utf8')).toBe('CANARY_ESLINT\n');
  });

  it('rejects dangling file symlinks pointing outside cwd', () => {
    const outsideTarget = path.join(outsideDir, 'created-via-dangling.txt');
    fs.symlinkSync(outsideTarget, path.join(workspaceDir, 'dangling.txt'));

    expect(() => writeText(workspaceDir, 'dangling.txt', 'should not write')).toThrow(
      /symbolic link.*dangling\.txt/i
    );
    expect(fs.existsSync(outsideTarget)).toBe(false);
  });

  it('rejects parent directory symlinks such as .windsurf/rules', () => {
    const outsideRulesDir = path.join(outsideDir, 'rules_dir');
    fs.mkdirSync(outsideRulesDir, { recursive: true });
    fs.mkdirSync(path.join(workspaceDir, '.windsurf'), { recursive: true });
    fs.symlinkSync(outsideRulesDir, path.join(workspaceDir, '.windsurf', 'rules'));

    expect(() => writeText(workspaceDir, '.windsurf/rules/ai-guardrails.md', 'rules')).toThrow(
      /symbolic link.*\.windsurf[/\\]rules/i
    );
    expect(() => generateAiRules(workspaceDir)).toThrow(/symbolic link.*\.windsurf[/\\]rules/i);
    expect(fs.existsSync(path.join(outsideRulesDir, 'ai-guardrails.md'))).toBe(false);
  });

  it('rejects relative .. escapes and absolute paths outside cwd', () => {
    const outsideFile = path.join(outsideDir, 'escape.txt');
    fs.writeFileSync(outsideFile, 'UNCHANGED', 'utf8');

    expect(() => writeText(workspaceDir, '../outside/escape.txt', 'pwned')).toThrow(
      /outside workspace/i
    );
    expect(() => writeText(workspaceDir, 'nested/../../outside/escape.txt', 'pwned')).toThrow(
      /outside workspace/i
    );
    expect(() => writeText(workspaceDir, outsideFile, 'pwned')).toThrow(/outside workspace/i);
    expect(() => readText(workspaceDir, '../outside/escape.txt')).toThrow(/outside workspace/i);
    expect(() => readJsonStrict(workspaceDir, '../outside/escape.txt')).toThrow(
      /outside workspace/i
    );
    expect(() => removeFileIfExists(workspaceDir, '../outside/escape.txt')).toThrow(
      /outside workspace/i
    );

    expect(fs.readFileSync(outsideFile, 'utf8')).toBe('UNCHANGED');
  });

  it('supports normal nested directory creation, reads, writes, and removal inside cwd', () => {
    writeText(workspaceDir, 'nested/dir/hello.txt', 'hello world');
    expect(fileExists(workspaceDir, 'nested/dir/hello.txt')).toBe(true);
    expect(readText(workspaceDir, 'nested/dir/hello.txt')).toBe('hello world');

    writeJson(workspaceDir, 'config/data.json', { ok: true, count: 2 });
    expect(
      readJsonStrict<{ ok: boolean; count: number }>(workspaceDir, 'config/data.json')
    ).toEqual({
      ok: true,
      count: 2
    });

    expect(() => readJsonStrict(workspaceDir, 'does-not-exist.json')).toThrow(/ENOENT/);
    writeText(workspaceDir, 'broken.json', '{not valid json');
    expect(() => readJsonStrict(workspaceDir, 'broken.json')).toThrow(SyntaxError);

    removeFileIfExists(workspaceDir, 'nested/dir/hello.txt');
    expect(fileExists(workspaceDir, 'nested/dir/hello.txt')).toBe(false);
    expect(() => removeFileIfExists(workspaceDir, 'nested/dir/hello.txt')).not.toThrow();
  });

  it('generates all AI rule files normally inside a clean workspace when all tools are requested', () => {
    generateAiRules(workspaceDir, { tools: [...VALID_AI_TOOLS] });

    const expectedFiles = [
      'AGENTS.md',
      'CLAUDE.md',
      '.github/copilot-instructions.md',
      '.cursor/rules/ai-guardrails.mdc',
      '.windsurf/rules/ai-guardrails.md',
      '.kiro/steering/ai-guardrails.md'
    ];

    for (const rel of expectedFiles) {
      expect(fileExists(workspaceDir, rel)).toBe(true);
      expect(readText(workspaceDir, rel)).toContain('AI-Guardrails Mandatory Instructions');
    }
  });

  it('rejects symlinked shared AI instruction files such as CLAUDE.md', () => {
    const canary = path.join(outsideDir, 'canary-claude.md');
    fs.writeFileSync(canary, '# OUTSIDE CLAUDE\n', 'utf8');
    fs.symlinkSync(canary, path.join(workspaceDir, 'CLAUDE.md'));

    expect(() => generateAiRules(workspaceDir, { tools: ['claude'] })).toThrow(
      /symbolic link.*CLAUDE\.md/i
    );
    expect(fs.readFileSync(canary, 'utf8')).toBe('# OUTSIDE CLAUDE\n');
  });
});
