import { parseArgs } from 'node:util';

/** Parsed boolean flags supported by the `ai-guardrails` CLI. */
export type CliOptions = {
  yes: boolean;
  dryRun: boolean;
  force: boolean;
  skipAiRules: boolean;
  skipInstall: boolean;
  help: boolean;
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
  help: false
};

/** Formats the CLI help and usage banner text. */
export const formatUsage = (): string =>
  [
    'Usage:',
    '  npx eslint-plugin-ai-guardrails init [options]',
    '  npx ai-guardrails init [options]',
    '',
    'Options:',
    '  -y, --yes            Skip interactive confirmation prompt',
    '      --dry-run        Preview planned changes without modifying files or installing packages',
    '      --force          Overwrite existing configs, scripts, and AI rules (creates .bak backups)',
    '      --skip-ai-rules  Skip generating AI assistant rule files',
    '      --skip-install   Skip installing missing devDependencies',
    '  -h, --help           Show this help message'
  ].join('\n');

/** Parses raw CLI arguments into a command and validated option flags. */
export const parseCliArgs = (argv: string[]): ParsedCliArgs => {
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: {
        yes: { type: 'boolean', short: 'y', default: false },
        'dry-run': { type: 'boolean', default: false },
        force: { type: 'boolean', default: false },
        'skip-ai-rules': { type: 'boolean', default: false },
        'skip-install': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false }
      }
    });

    if (positionals.length > 1) {
      return {
        command: positionals[0],
        options: DEFAULT_CLI_OPTIONS,
        error: `Unexpected argument: ${positionals[1]}`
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
        help: Boolean(values.help)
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
