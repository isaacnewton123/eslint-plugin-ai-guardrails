/**
 * Integration smoke tests — verify the plugin loads correctly
 * and exports match the expected public API surface.
 */
import type { TSESLint } from '@typescript-eslint/utils';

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

  it('exports configs.recommended (legacy)', () => {
    expect(plugin.configs).toBeDefined();
    expect(plugin.configs.recommended).toBeDefined();
    expect(plugin.configs.recommended.plugins).toContain('ai-guardrails');
  });

  it('exports flatConfigs.recommended (ESLint v9)', () => {
    expect(plugin.flatConfigs).toBeDefined();
    expect(plugin.flatConfigs.recommended).toBeDefined();
    expect(plugin.flatConfigs.recommended.name).toBe('ai-guardrails/recommended');
    expect(plugin.flatConfigs.recommended.plugins).toHaveProperty('ai-guardrails');
    expect(plugin.flatConfigs.recommended.rules).toEqual({
      'ai-guardrails/max-file-lines': 'warn',
      'ai-guardrails/max-function-lines': 'warn',
      'ai-guardrails/no-orphan-todos': 'error',
      'ai-guardrails/no-ai-obvious-comments': 'warn'
    });
  });

  it('keeps legacy configs.recommended and flatConfigs.recommended files and rules in parity', () => {
    const legacyOverride = plugin.configs.recommended.overrides[0];
    const flatRecommended = plugin.flatConfigs.recommended;

    expect(legacyOverride.files).toEqual(flatRecommended.files);
    expect(legacyOverride.files).not.toBe(flatRecommended.files);
    expect(legacyOverride.rules).toEqual(flatRecommended.rules);
    expect(legacyOverride.rules).not.toBe(flatRecommended.rules);
  });

  it('default export has flatConfigs (CJS interop)', () => {
    const defaultExport = plugin.default;
    expect(defaultExport).toBeDefined();
    expect(defaultExport.flatConfigs).toBeDefined();
    expect(defaultExport.flatConfigs.recommended).toBeDefined();
    expect(defaultExport.rules).toBeDefined();
    expect(defaultExport.configs).toBeDefined();
  });

  it('plugin.meta has name and version', () => {
    const defaultExport = plugin.default;
    expect(defaultExport.meta).toBeDefined();
    expect(defaultExport.meta.name).toBe('eslint-plugin-ai-guardrails');
    expect(typeof defaultExport.meta.version).toBe('string');
  });

  it('flatConfigs.recommended.plugins["ai-guardrails"] references the plugin itself', () => {
    const pluginRef = plugin.flatConfigs.recommended.plugins['ai-guardrails'];
    expect(pluginRef.rules).toBe(plugin.rules);
  });

  it('each rule has required meta fields', () => {
    type AnyRuleModule = TSESLint.RuleModule<string, readonly object[]>;
    const rules = plugin.rules as Record<string, AnyRuleModule>;
    for (const r of Object.values(rules)) {
      expect(r.meta).toBeDefined();
      expect(r.meta.type).toBeDefined();
      expect(r.meta.docs).toBeDefined();
      expect(r.meta.docs?.description).toBeDefined();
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

  it('defers loading @typescript-eslint/parser until flatConfigs.recommended is read and caches the preset', () => {
    const parserLoadSpy = jest.fn();
    const fakeParser = { parseForESLint: jest.fn() };

    jest.isolateModules(() => {
      jest.doMock('@typescript-eslint/parser', () => {
        parserLoadSpy();
        return fakeParser;
      });

      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const isolatedPlugin = require('../src/index');

      // Importing the plugin and reading non-flat exports or the flatConfigs container must not load the parser
      expect(isolatedPlugin.rules).toBeDefined();
      expect(isolatedPlugin.configs.recommended).toBeDefined();
      expect(isolatedPlugin.flatConfigs).toBeDefined();
      expect(Object.keys(isolatedPlugin.flatConfigs)).toContain('recommended');
      expect(parserLoadSpy).not.toHaveBeenCalled();

      // First read of flatConfigs.recommended loads the parser once
      const firstRead = isolatedPlugin.flatConfigs.recommended;
      expect(parserLoadSpy).toHaveBeenCalledTimes(1);
      expect(firstRead.languageOptions.parser).toBe(fakeParser);

      // Subsequent reads return the cached reference without reloading the parser
      const secondRead = isolatedPlugin.flatConfigs.recommended;
      const defaultExportRead = isolatedPlugin.default.flatConfigs.recommended;
      expect(secondRead).toBe(firstRead);
      expect(defaultExportRead).toBe(firstRead);
      expect(parserLoadSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('resolves languageOptions.parser to undefined without throwing when @typescript-eslint/parser is missing', () => {
    jest.isolateModules(() => {
      jest.doMock('@typescript-eslint/parser', () => {
        throw new Error("Cannot find module '@typescript-eslint/parser'");
      });

      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const isolatedPlugin = require('../src/index');
      const recommended = isolatedPlugin.flatConfigs.recommended;

      expect(recommended).toBeDefined();
      expect(recommended.languageOptions.parser).toBeUndefined();
      expect(isolatedPlugin.flatConfigs.recommended).toBe(recommended);
    });
  });
});
