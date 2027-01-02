/**
 * Integration smoke tests — verify the plugin loads correctly
 * and exports match the expected public API surface.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { TSESLint } from '@typescript-eslint/utils';

const PRESET_NAMES = ['relaxed', 'recommended', 'strict'] as const;

describe('plugin exports', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const plugin = require('../src/index');

  it('exports rules', () => {
    expect(plugin.rules).toBeDefined();
    expect(Object.keys(plugin.rules)).toEqual(
      expect.arrayContaining([
        'max-file-lines',
        'max-function-lines',
        'no-orphan-todos',
        'no-ai-obvious-comments'
      ])
    );
  });

  it('exports configs.relaxed, configs.recommended, and configs.strict (legacy)', () => {
    expect(plugin.configs).toBeDefined();
    for (const preset of PRESET_NAMES) {
      expect(plugin.configs[preset]).toBeDefined();
      expect(plugin.configs[preset].plugins).toContain('ai-guardrails');
    }
  });

  it('exports flatConfigs.relaxed, flatConfigs.recommended, and flatConfigs.strict (ESLint v9)', () => {
    expect(plugin.flatConfigs).toBeDefined();

    expect(plugin.flatConfigs.relaxed).toBeDefined();
    expect(plugin.flatConfigs.relaxed.name).toBe('ai-guardrails/relaxed');
    expect(plugin.flatConfigs.relaxed.plugins).toHaveProperty('ai-guardrails');
    expect(plugin.flatConfigs.relaxed.rules).toEqual({
      'ai-guardrails/max-file-lines': ['warn', { max: 500 }],
      'ai-guardrails/max-function-lines': ['warn', { max: 80 }],
      'ai-guardrails/no-orphan-todos': 'warn',
      'ai-guardrails/no-ai-obvious-comments': 'warn'
    });

    expect(plugin.flatConfigs.recommended).toBeDefined();
    expect(plugin.flatConfigs.recommended.name).toBe('ai-guardrails/recommended');
    expect(plugin.flatConfigs.recommended.plugins).toHaveProperty('ai-guardrails');
    expect(plugin.flatConfigs.recommended.rules).toEqual({
      'ai-guardrails/max-file-lines': 'warn',
      'ai-guardrails/max-function-lines': 'warn',
      'ai-guardrails/no-orphan-todos': 'error',
      'ai-guardrails/no-ai-obvious-comments': 'warn'
    });

    expect(plugin.flatConfigs.strict).toBeDefined();
    expect(plugin.flatConfigs.strict.name).toBe('ai-guardrails/strict');
    expect(plugin.flatConfigs.strict.plugins).toHaveProperty('ai-guardrails');
    expect(plugin.flatConfigs.strict.rules).toEqual({
      'ai-guardrails/max-file-lines': ['error', { max: 200 }],
      'ai-guardrails/max-function-lines': ['error', { max: 30 }],
      'ai-guardrails/no-orphan-todos': ['error', { requireReference: true, requireDate: true }],
      'ai-guardrails/no-ai-obvious-comments': 'error'
    });
  });

  it('keeps legacy configs and flatConfigs files and rules in parity without shared mutable refs', () => {
    for (const preset of PRESET_NAMES) {
      const legacyOverride = plugin.configs[preset].overrides[0];
      const flatPreset = plugin.flatConfigs[preset];

      expect(legacyOverride.files).toEqual(flatPreset.files);
      expect(legacyOverride.files).not.toBe(flatPreset.files);
      expect(legacyOverride.rules).toEqual(flatPreset.rules);
      expect(legacyOverride.rules).not.toBe(flatPreset.rules);
    }

    const legacyStrictMax =
      plugin.configs.strict.overrides[0].rules['ai-guardrails/max-file-lines'];
    const flatStrictMax = plugin.flatConfigs.strict.rules['ai-guardrails/max-file-lines'];
    expect(legacyStrictMax).not.toBe(flatStrictMax);
    expect(legacyStrictMax[1]).not.toBe(flatStrictMax[1]);
  });

  it('default export has flatConfigs (CJS interop)', () => {
    const defaultExport = plugin.default;
    expect(defaultExport).toBeDefined();
    expect(defaultExport.flatConfigs).toBeDefined();
    for (const preset of PRESET_NAMES) {
      expect(defaultExport.flatConfigs[preset]).toBeDefined();
      expect(defaultExport.configs[preset]).toBeDefined();
    }
    expect(defaultExport.rules).toBeDefined();
  });

  it('plugin.meta has name and version', () => {
    const defaultExport = plugin.default;
    expect(defaultExport.meta).toBeDefined();
    expect(defaultExport.meta.name).toBe('eslint-plugin-ai-guardrails');
    expect(typeof defaultExport.meta.version).toBe('string');
  });

  it('each flatConfig references the plugin itself under plugins["ai-guardrails"]', () => {
    for (const preset of PRESET_NAMES) {
      const pluginRef = plugin.flatConfigs[preset].plugins['ai-guardrails'];
      expect(pluginRef.rules).toBe(plugin.rules);
    }
  });

  it('each rule has required meta fields and valid docs.url matching the docs site and docs/rules/<name>.md', () => {
    type AnyRuleModule = TSESLint.RuleModule<string, readonly object[]>;
    const rules = plugin.rules as Record<string, AnyRuleModule>;
    const docsDir = path.join(__dirname, '..', 'docs', 'rules');

    for (const [ruleName, r] of Object.entries(rules)) {
      expect(ruleName.length).toBeGreaterThan(0);
      expect(r.meta).toBeDefined();
      expect(r.meta.type).toBeDefined();
      expect(r.meta.docs).toBeDefined();
      expect(r.meta.docs?.description).toBeDefined();
      expect(r.meta.docs?.url).toBeDefined();

      const parsedUrl = new URL(r.meta.docs?.url as string);
      expect(parsedUrl.origin).toBe('https://eslint-ai-guardrails.vercel.app');
      expect(parsedUrl.pathname).toBe(`/docs/${ruleName}`);
      expect(fs.existsSync(path.join(docsDir, `${ruleName}.md`))).toBe(true);

      expect(r.meta.schema).toBeDefined();
      expect(r.meta.messages).toBeDefined();
      expect(typeof r.create).toBe('function');
    }
  });
});

describe('lazy @typescript-eslint/parser loading', () => {
  afterEach(() => {
    jest.resetModules();
    jest.dontMock('@typescript-eslint/parser');
  });

  it('defers loading @typescript-eslint/parser until a flatConfig is read and caches all presets', () => {
    const parserLoadSpy = jest.fn();
    const fakeParser = { parseForESLint: jest.fn() };

    jest.isolateModules(() => {
      jest.doMock('@typescript-eslint/parser', () => {
        parserLoadSpy();
        return fakeParser;
      });

      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const isolatedPlugin = require('../src/index');

      expect(isolatedPlugin.rules).toBeDefined();
      expect(isolatedPlugin.configs.relaxed).toBeDefined();
      expect(isolatedPlugin.configs.recommended).toBeDefined();
      expect(isolatedPlugin.configs.strict).toBeDefined();
      expect(isolatedPlugin.flatConfigs).toBeDefined();
      expect(Object.keys(isolatedPlugin.flatConfigs)).toEqual(['relaxed', 'recommended', 'strict']);
      expect(parserLoadSpy).not.toHaveBeenCalled();

      const firstRead = isolatedPlugin.flatConfigs.recommended;
      expect(parserLoadSpy).toHaveBeenCalledTimes(1);
      expect(firstRead.languageOptions.parser).toBe(fakeParser);

      const secondRead = isolatedPlugin.flatConfigs.recommended;
      const defaultExportRead = isolatedPlugin.default.flatConfigs.recommended;
      const strictRead = isolatedPlugin.flatConfigs.strict;
      const relaxedRead = isolatedPlugin.flatConfigs.relaxed;

      expect(secondRead).toBe(firstRead);
      expect(defaultExportRead).toBe(firstRead);
      expect(strictRead.languageOptions.parser).toBe(fakeParser);
      expect(relaxedRead.languageOptions.parser).toBe(fakeParser);
      expect(isolatedPlugin.flatConfigs.strict).toBe(strictRead);
      expect(isolatedPlugin.flatConfigs.relaxed).toBe(relaxedRead);
      expect(parserLoadSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('omits languageOptions without throwing when @typescript-eslint/parser is missing', () => {
    jest.isolateModules(() => {
      jest.doMock('@typescript-eslint/parser', () => {
        throw new Error("Cannot find module '@typescript-eslint/parser'");
      });

      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const isolatedPlugin = require('../src/index');

      for (const preset of PRESET_NAMES) {
        const flatPreset = isolatedPlugin.flatConfigs[preset];
        expect(flatPreset).toBeDefined();
        expect('languageOptions' in flatPreset).toBe(false);
        expect(flatPreset.languageOptions).toBeUndefined();
        expect(isolatedPlugin.flatConfigs[preset]).toBe(flatPreset);
      }
    });
  });
});
