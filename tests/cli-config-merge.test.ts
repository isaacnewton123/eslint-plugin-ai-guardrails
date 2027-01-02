import { detectConfiguredPreset, mergeEslintFlatConfig } from '../src/cli/eslint-config-merge';

describe('AST-based ESLint flat config merge (magicast)', () => {
  it('merges ESM export default array while preserving user imports and comments', () => {
    const input = [
      '// Top-level project header',
      "import js from '@eslint/js';",
      '',
      'export default [',
      '  // Keep this inline comment',
      '  js.configs.recommended,',
      '];',
      ''
    ].join('\n');

    const result = mergeEslintFlatConfig(input, 'recommended');
    expect(result.status).toBe('merged');
    if (result.status !== 'merged') return;

    expect(result.content).toContain('// Top-level project header');
    expect(result.content).toContain('// Keep this inline comment');
    expect(result.content).toContain("import aiGuardrails from 'eslint-plugin-ai-guardrails'");
    expect(result.content).toContain('aiGuardrails.flatConfigs.recommended');

    // Second pass detects existing plugin reference and skips cleanly
    const second = mergeEslintFlatConfig(result.content, 'recommended');
    expect(second).toEqual({ status: 'already-configured' });
  });

  it('merges export default defineConfig([...]) and variadic defineConfig(...)', () => {
    const arrayWrapped = [
      "import { defineConfig } from 'eslint/config';",
      "import js from '@eslint/js';",
      'export default defineConfig([js.configs.recommended]);',
      ''
    ].join('\n');

    const res1 = mergeEslintFlatConfig(arrayWrapped, 'strict');
    expect(res1.status).toBe('merged');
    if (res1.status === 'merged') {
      expect(res1.content).toContain('aiGuardrails.flatConfigs.strict');
      expect(res1.content).toContain('defineConfig(');
    }

    const variadic = [
      "import { defineConfig } from 'eslint/config';",
      "import js from '@eslint/js';",
      'export default defineConfig(js.configs.recommended);',
      ''
    ].join('\n');

    const res2 = mergeEslintFlatConfig(variadic, 'relaxed');
    expect(res2.status).toBe('merged');
    if (res2.status === 'merged') {
      expect(res2.content).toContain('aiGuardrails.flatConfigs.relaxed');
    }
  });

  it('merges export default tseslint.config(...) and TypeScript typed identifier exports', () => {
    const tseslintInput = [
      "import tseslint from 'typescript-eslint';",
      'export default tseslint.config(...tseslint.configs.recommended);',
      ''
    ].join('\n');

    const res1 = mergeEslintFlatConfig(tseslintInput, 'recommended');
    expect(res1.status).toBe('merged');
    if (res1.status === 'merged') {
      expect(res1.content).toContain('aiGuardrails.flatConfigs.recommended');
    }

    const tsTypedInput = [
      "import type { Linter } from 'eslint';",
      "import js from '@eslint/js';",
      '',
      'const config: Linter.Config[] = [',
      '  // Typed flat config',
      '  js.configs.recommended,',
      '];',
      '',
      'export default config;',
      ''
    ].join('\n');

    const res2 = mergeEslintFlatConfig(tsTypedInput, 'strict');
    expect(res2.status).toBe('merged');
    if (res2.status === 'merged') {
      expect(res2.content).toContain("import type { Linter } from 'eslint'");
      expect(res2.content).toContain('// Typed flat config');
      expect(res2.content).toContain('aiGuardrails.flatConfigs.strict');
    }
  });

  it('merges CommonJS module.exports = [...] while preserving comments and use strict', () => {
    const cjsInput = [
      "'use strict';",
      '// CommonJS eslint config',
      "const js = require('@eslint/js');",
      '',
      'module.exports = [',
      '  // keep cjs rule comment',
      '  js.configs.recommended,',
      '];',
      ''
    ].join('\n');

    const res = mergeEslintFlatConfig(cjsInput, 'recommended');
    expect(res.status).toBe('merged');
    if (res.status !== 'merged') return;

    expect(res.content).toContain("'use strict'");
    expect(res.content).toContain('// CommonJS eslint config');
    expect(res.content).toContain('// keep cjs rule comment');
    expect(res.content).toContain("const aiGuardrails = require('eslint-plugin-ai-guardrails');");
    expect(res.content).toContain('aiGuardrails.flatConfigs.recommended');
    expect(mergeEslintFlatConfig(res.content, 'recommended')).toEqual({
      status: 'already-configured'
    });
  });

  it('avoids binding collisions when aiGuardrails identifier is already declared', () => {
    const input = [
      'const aiGuardrails = { custom: true };',
      'export default [aiGuardrails];',
      ''
    ].join('\n');

    const res = mergeEslintFlatConfig(input, 'recommended');
    expect(res.status).toBe('merged');
    if (res.status === 'merged') {
      expect(res.content).toMatch(
        /import aiGuardrailsPlugin1 from ['"]eslint-plugin-ai-guardrails['"]/
      );
      expect(res.content).toContain('aiGuardrailsPlugin1.flatConfigs.recommended');
    }
  });

  it('returns unsupported with a descriptive reason for dynamic exports or syntax errors', () => {
    const dynamic = 'export default buildConfig({ strict: true });\n';
    const dynamicRes = mergeEslintFlatConfig(dynamic, 'recommended');
    expect(dynamicRes.status).toBe('unsupported');
    if (dynamicRes.status === 'unsupported') {
      expect(dynamicRes.reason).toMatch(/unsupported/i);
    }

    const broken = 'export default [ @@@ invalid syntax\n';
    const brokenRes = mergeEslintFlatConfig(broken, 'recommended');
    expect(brokenRes.status).toBe('unsupported');
    if (brokenRes.status === 'unsupported') {
      expect(brokenRes.reason).toMatch(/could not parse/i);
    }
  });

  it('detects configured preset from ESLint config source', () => {
    expect(detectConfiguredPreset('export default [aiGuardrails.flatConfigs.strict];')).toBe(
      'strict'
    );
    expect(detectConfiguredPreset('export default [aiGuardrails.flatConfigs.relaxed];')).toBe(
      'relaxed'
    );
    expect(detectConfiguredPreset('export default [];')).toBeNull();
  });
});
