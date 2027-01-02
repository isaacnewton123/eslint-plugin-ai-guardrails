import { parseArgs } from 'node:util';
import { type AiRulePlatformId, VALID_AI_RULE_PLATFORMS } from './ai-rules';

/** Parsed boolean flags supported by the `ai-guardrails` CLI. */
export type CliOptions = {
  yes: boolean;
  dryRun: boolean;
  force: boolean;
  skipAiRules: boolean;
  skipInstall: boolean;
  help: boolean;
  version: boolean;
  aiRules?: AiRulePlatformId[];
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
  version: false
};

/** Formats the CLI help and usage banner text. */
export const formatUsage = (): string =>
  [
    'Usage:',
    '  npx eslint-plugin-ai-guardrails init [options]',
    '  npx ai-guardrails init [options]',
    '',
    'Options:',
    '  -y, --yes                  Skip interactive confirmation prompt',
    '      --dry-run              Preview planned changes without modifying files or installing packages',
    '      --force                Overwrite existing configs, scripts, and AI rules (creates .bak backups)',
    '      --ai-rules <platforms> Generate AI rules only for comma-separated targets (windsurf,cursor,agents,kiro)',
    '      --skip-ai-rules        Skip generating AI assistant rule files',
    '      --skip-install         Skip installing missing devDependencies',
    '  -v, --version              Show package version',
    '  -h, --help                 Show this help message'
  ].join('\n');

const VALID_PLATFORM_SET = new Set<string>(VALID_AI_RULE_PLATFORMS);

const parseAiRulesFilter = (
  raw: string | undefined
): { platforms?: AiRulePlatformId[]; error?: string } => {
  if (raw === undefined) {
    return {};
  }

  const tokens = raw
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);

  if (tokens.length === 0) {
    return {
      error: `Invalid --ai-rules value "${raw}". Valid targets: ${VALID_AI_RULE_PLATFORMS.join(', ')}`
    };
  }

  const invalid = tokens.filter((token) => !VALID_PLATFORM_SET.has(token));
  if (invalid.length > 0) {
    return {
      error: `Invalid --ai-rules target(s): ${invalid.join(', ')}. Valid targets: ${VALID_AI_RULE_PLATFORMS.join(', ')}`
    };
  }

  return { platforms: Array.from(new Set(tokens)) as AiRulePlatformId[] };
};

const PARSE_ARGS_OPTIONS = {
  yes: { type: 'boolean', short: 'y', default: false },
  'dry-run': { type: 'boolean', default: false },
  force: { type: 'boolean', default: false },
  'ai-rules': { type: 'string' },
  'skip-ai-rules': { type: 'boolean', default: false },
  'skip-install': { type: 'boolean', default: false },
  version: { type: 'boolean', short: 'v', default: false },
  help: { type: 'boolean', short: 'h', default: false }
} as const;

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

    const aiRulesResult = parseAiRulesFilter(values['ai-rules']);
    if (aiRulesResult.error) {
      return {
        command: positionals[0],
        options: DEFAULT_CLI_OPTIONS,
        error: aiRulesResult.error
      };
    }

    return {
      command: positionals[0],
      options: {
        yes: Boolean(values.yes),
        dryRun: Boolean(values['dry-run']),
        force: Boolean(values.force),
        skipAiRules: Boolean(values['skip-ai-rules']),
        skipInstall: Boolean(values['skip-install']),
        help: Boolean(values.help),
        version: Boolean(values.version),
        ...(aiRulesResult.platforms ? { aiRules: aiRulesResult.platforms } : {})
      }
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      options: DEFAULT_CLI_OPTIONS,
      error: message
    };
  }
};
