import type { PresetName } from '../configs/presets';
import { mergeEslintFlatConfig } from './eslint-config-merge';
import type { ConfigFormatOption } from './options';
import type { FileAction, RemoveAction } from './planner';
import {
  type EslintFlatConfigFile,
  type ProjectProfile,
  isCjsConfigFile,
  isTypeScriptConfigFile,
  needsJitiForTsConfig
} from './profile';
import {
  type ConfigSyntax,
  type Framework,
  getEslintManualSnippet,
  getFrameworkEslintConfig
} from './templates';
import { fileExists, readText } from './utils';

/** Planned ESLint flat config action, resolved target file, and removals. */
export type PlannedEslintConfig = {
  action: FileAction;
  targetFile: EslintFlatConfigFile;
  syntax: ConfigSyntax;
  supersededRemovals: RemoveAction[];
};

const resolveConfigFilename = (
  framework: Framework,
  profile: ProjectProfile,
  format: ConfigFormatOption = 'auto'
): EslintFlatConfigFile => {
  if (format === 'js') return 'eslint.config.js';
  if (format === 'mjs') return 'eslint.config.mjs';
  if (format === 'cjs') return 'eslint.config.cjs';
  if (format === 'ts') return 'eslint.config.ts';
  if (format === 'mts') return 'eslint.config.mts';
  if (format === 'cts') return 'eslint.config.cts';
  if (format === 'esm') return profile.isEsm ? 'eslint.config.js' : 'eslint.config.mjs';

  if (framework === 'vite') {
    return profile.isEsm ? 'eslint.config.js' : 'eslint.config.mjs';
  }
  return 'eslint.config.mjs';
};

const resolveConfigSyntax = (filename: EslintFlatConfigFile, isEsm: boolean): ConfigSyntax => {
  if (isCjsConfigFile(filename)) return 'cjs';
  if (isTypeScriptConfigFile(filename)) return 'ts';
  if (filename === 'eslint.config.js' && !isEsm) return 'cjs';
  return 'esm';
};

const planExistingEslintMerge = (
  cwd: string,
  existing: EslintFlatConfigFile,
  profile: ProjectProfile,
  preset: PresetName
): PlannedEslintConfig => {
  const existingContent = readText(cwd, existing);
  const mergeResult = mergeEslintFlatConfig(existingContent, preset);
  const syntax = resolveConfigSyntax(existing, profile.isEsm);

  if (mergeResult.status === 'already-configured') {
    return {
      targetFile: existing,
      syntax,
      supersededRemovals: [],
      action: {
        path: existing,
        action: 'skip',
        content: existingContent,
        skipReason: 'already configured'
      }
    };
  }

  if (mergeResult.status === 'merged') {
    return {
      targetFile: existing,
      syntax,
      supersededRemovals: [],
      action: {
        path: existing,
        action: 'merge',
        content: mergeResult.content,
        backupPath: `${existing}.bak`
      }
    };
  }

  return {
    targetFile: existing,
    syntax,
    supersededRemovals: [],
    action: {
      path: existing,
      action: 'skip',
      content: existingContent,
      skipReason: mergeResult.reason,
      manualHint: getEslintManualSnippet(existing, preset, profile.isEsm)
    }
  };
};

/** Plans creation, AST merge, overwrite, or fallback skip for ESLint config. */
export const planEslintConfig = (
  cwd: string,
  framework: Framework,
  profile: ProjectProfile,
  options: {
    force: boolean;
    preset: PresetName;
    configFormat?: ConfigFormatOption;
    hasSplitTsConfig: boolean;
  }
): PlannedEslintConfig => {
  const existing = profile.existingEslintConfig;
  if (existing && !options.force) {
    return planExistingEslintMerge(cwd, existing, profile, options.preset);
  }

  const hasExplicitFormat = Boolean(options.configFormat && options.configFormat !== 'auto');
  const preferred = resolveConfigFilename(framework, profile, options.configFormat);
  const targetFile = existing && !hasExplicitFormat ? existing : preferred;
  const syntax = resolveConfigSyntax(targetFile, profile.isEsm);
  const content = getFrameworkEslintConfig(framework, options.preset, {
    syntax,
    hasReact: profile.hasReact,
    hasSplitTsConfig: options.hasSplitTsConfig
  });

  const supersededRemovals: RemoveAction[] =
    existing && options.force && existing !== targetFile
      ? [{ path: existing, action: 'remove', backupPath: `${existing}.bak` }]
      : [];

  const exists = fileExists(cwd, targetFile);
  const action: FileAction = exists
    ? { path: targetFile, action: 'overwrite', content, backupPath: `${targetFile}.bak` }
    : { path: targetFile, action: 'create', content };

  return { targetFile, syntax, supersededRemovals, action };
};

/** Computes extra devDeps required for a framework and config format. */
export const computeAdditionalDevDeps = (
  framework: Framework,
  profile: ProjectProfile,
  options: { scaffoldVite: boolean; configFile: EslintFlatConfigFile; nodeVersion?: string }
): string[] => {
  const deps: string[] = [];

  if (framework === 'vite') {
    deps.push('@eslint/js', 'globals');
    if (options.scaffoldVite) {
      deps.push('vite-plugin-checker', '@vitejs/plugin-react');
    }
    if (profile.hasReact) {
      deps.push('eslint-plugin-react-hooks', 'eslint-plugin-react-refresh');
    }
  } else if (framework === 'nextjs') {
    deps.push('@eslint/js', 'globals', 'eslint-plugin-react-hooks');
  }

  if (isTypeScriptConfigFile(options.configFile) && needsJitiForTsConfig(options.nodeVersion)) {
    deps.push('jiti');
  }

  return deps;
};
