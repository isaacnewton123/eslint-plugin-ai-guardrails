import { parseArgs } from 'node:util';
import { type PresetName, VALID_PRESETS } from '../configs/presets';
import { type AiToolId, VALID_AI_TOOLS } from './ai-rules';
import { type Framework, VALID_FRAMEWORKS } from './templates';

/** Supported `--config-format` CLI option values. */
export const VALID_CONFIG_FORMATS = [
  'auto',
  'esm',
  'cjs',
  'ts',
  'js',
  'mjs',
  'mts',
  'cts'
] as const;

/** Union of valid `--config-format` CLI option values. */
export type ConfigFormatOption = (typeof VALID_CONFIG_FORMATS)[number];

/** Parsed flags supported by the `ai-guardrails` CLI. */
export type CliOptions = {
  yes: boolean;
  dryRun: boolean;
  force: boolean;
  skipAiRules: boolean;
  skipInstall: boolean;
  help: boolean;
  version: boolean;
  preset: PresetName;
  aiTools?: AiToolId[];
  framework?: Framework;
  configFormat?: ConfigFormatOption;
};

/** Result of parsing CLI argv into a command, flags, and optional error. */
export type ParsedCliArgs = {
  command?: string;
  options: CliOptions;
  error?: string;
};

/** Default flag values when no CLI options are supplied. */
export const DEFAULT_CLI_OPTIONS: CliOptions = {
  yes: false,
  dryRun: false,
  force: false,
  skipAiRules: false,
  skipInstall: false,
  help: false,
  version: false,
  preset: 'recommended'
};

/** Formats the CLI help and usage banner text. */
export const formatUsage = (): string =>
  [
    'Usage:',
    '  npx eslint-plugin-ai-guardrails init [options]',
    '  npx ai-guardrails init [options]',
    '  npx ai-guardrails sync [options]',
    '',
    'Commands:',
    '  init                       Initialize ESLint flat config, scripts, deps, and AI rules',
    '  sync                       Sync AI assistant rule files to a preset without touching scripts or deps',
    '',
    'Options:',
    '  -y, --yes                  Skip interactive confirmation prompt',
    '      --dry-run              Preview planned changes without modifying files or installing packages',
    '      --force                Overwrite existing configs, scripts, and dedicated AI rules (creates .bak backups)',
    `      --framework <name>     Override detected framework (${VALID_FRAMEWORKS.join(', ')})`,
    `      --config-format <fmt>  Target ESLint config format (${VALID_CONFIG_FORMATS.join(', ')})`,
    `      --ai-tools <list>      Target AI assistants (${VALID_AI_TOOLS.join(',')},all; auto-detected when omitted)`,
    `      --preset <name>        ESLint & AI rules preset (${VALID_PRESETS.join(', ')}; default: recommended)`,
    '      --skip-ai-rules        Skip detecting and generating AI assistant rule files',
    '      --skip-install         Skip installing missing devDependencies',
    '  -v, --version              Show package version',
    '  -h, --help                 Show this help message'
  ].join('\n');

const VALID_TOOL_SET = new Set<string>(VALID_AI_TOOLS);
const VALID_PRESET_SET = new Set<string>(VALID_PRESETS);
const VALID_FRAMEWORK_SET = new Set<string>(VALID_FRAMEWORKS);
const VALID_CONFIG_FORMAT_SET = new Set<string>(VALID_CONFIG_FORMATS);

const parseAiToolsList = (
  raw: string | undefined,
  flagName: string
): { tools?: AiToolId[]; error?: string } => {
  if (raw === undefined) {
    return {};
  }

  const validChoices = [...VALID_AI_TOOLS, 'all'].join(', ');
  const tokens = raw
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);

  if (tokens.length === 0) {
    return {
      error: `Invalid ${flagName} value "${raw}". Valid choices: ${validChoices}`
    };
  }

  const invalid = tokens.filter((token) => token !== 'all' && !VALID_TOOL_SET.has(token));
  if (invalid.length > 0) {
    return {
      error: `Invalid ${flagName} target(s): ${invalid.join(', ')}. Valid choices: ${validChoices}`
    };
  }

  if (tokens.includes('all')) {
    return { tools: [...VALID_AI_TOOLS] };
  }

  return { tools: Array.from(new Set(tokens)) as AiToolId[] };
};

const parsePreset = (raw: string | undefined): { preset: PresetName; error?: string } => {
  if (raw === undefined) {
    return { preset: 'recommended' };
  }

  const normalized = raw.trim().toLowerCase();
  if (!VALID_PRESET_SET.has(normalized)) {
    return {
      preset: 'recommended',
      error: `Invalid --preset value "${raw}". Valid choices: ${VALID_PRESETS.join(', ')}`
    };
  }

  return { preset: normalized as PresetName };
};

const parseFramework = (raw: string | undefined): { framework?: Framework; error?: string } => {
  if (raw === undefined) {
    return {};
  }

  const normalized = raw.trim().toLowerCase();
  if (!VALID_FRAMEWORK_SET.has(normalized)) {
    return {
      error: `Invalid --framework value "${raw}". Valid choices: ${VALID_FRAMEWORKS.join(', ')}`
    };
  }

  return { framework: normalized as Framework };
};

const parseConfigFormat = (
  raw: string | undefined
): { configFormat?: ConfigFormatOption; error?: string } => {
  if (raw === undefined) {
    return {};
  }

  const normalized = raw.trim().toLowerCase();
  if (!VALID_CONFIG_FORMAT_SET.has(normalized)) {
    return {
      error: `Invalid --config-format value "${raw}". Valid choices: ${VALID_CONFIG_FORMATS.join(', ')}`
    };
  }

  return { configFormat: normalized as ConfigFormatOption };
};

const resolveAiToolsOption = (
  aiToolsRaw: string | undefined,
  aiRulesRaw: string | undefined
): { tools?: AiToolId[]; error?: string } => {
  if (aiToolsRaw !== undefined && aiRulesRaw !== undefined) {
    return { error: 'Cannot specify both --ai-tools and --ai-rules. Use --ai-tools.' };
  }
  if (aiToolsRaw !== undefined) {
    return parseAiToolsList(aiToolsRaw, '--ai-tools');
  }
  return parseAiToolsList(aiRulesRaw, '--ai-rules');
};

const PARSE_ARGS_OPTIONS = {
  yes: { type: 'boolean', short: 'y', default: false },
  'dry-run': { type: 'boolean', default: false },
  force: { type: 'boolean', default: false },
  framework: { type: 'string' },
  'config-format': { type: 'string' },
  'ai-tools': { type: 'string' },
  'ai-rules': { type: 'string' },
  preset: { type: 'string' },
  'skip-ai-rules': { type: 'boolean', default: false },
  'skip-install': { type: 'boolean', default: false },
  version: { type: 'boolean', short: 'v', default: false },
  help: { type: 'boolean', short: 'h', default: false }
} as const;

const buildOptionsFromValues = (
  values: Record<string, string | boolean | undefined>,
  command: string | undefined
): ParsedCliArgs => {
  const aiToolsResult = resolveAiToolsOption(
    values['ai-tools'] as string | undefined,
    values['ai-rules'] as string | undefined
  );
  if (aiToolsResult.error) {
    return { command, options: DEFAULT_CLI_OPTIONS, error: aiToolsResult.error };
  }

  const presetResult = parsePreset(values.preset as string | undefined);
  if (presetResult.error) {
    return { command, options: DEFAULT_CLI_OPTIONS, error: presetResult.error };
  }

  const frameworkResult = parseFramework(values.framework as string | undefined);
  if (frameworkResult.error) {
    return { command, options: DEFAULT_CLI_OPTIONS, error: frameworkResult.error };
  }

  const formatResult = parseConfigFormat(values['config-format'] as string | undefined);
  if (formatResult.error) {
    return { command, options: DEFAULT_CLI_OPTIONS, error: formatResult.error };
  }

  return {
    command,
    options: {
      yes: Boolean(values.yes),
      dryRun: Boolean(values['dry-run']),
      force: Boolean(values.force),
      skipAiRules: Boolean(values['skip-ai-rules']),
      skipInstall: Boolean(values['skip-install']),
      help: Boolean(values.help),
      version: Boolean(values.version),
      preset: presetResult.preset,
      ...(aiToolsResult.tools ? { aiTools: aiToolsResult.tools } : {}),
      ...(frameworkResult.framework ? { framework: frameworkResult.framework } : {}),
      ...(formatResult.configFormat ? { configFormat: formatResult.configFormat } : {})
    }
  };
};

/** Parses raw CLI arguments into a command and validated option flags. */
export const parseCliArgs = (argv: string[]): ParsedCliArgs => {
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: PARSE_ARGS_OPTIONS
    });

    if (positionals.length > 1) {
      return {
        command: positionals[0],
        options: DEFAULT_CLI_OPTIONS,
        error: `Unexpected argument: ${positionals[1]}`
      };
    }

    return buildOptionsFromValues(values, positionals[0]);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { options: DEFAULT_CLI_OPTIONS, error: message };
  }
};
