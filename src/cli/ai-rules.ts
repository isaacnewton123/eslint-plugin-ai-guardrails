import fs from 'node:fs';
import { PRESET_RULES, type PresetName } from '../configs/presets';
import { c } from './colors';
import { backupFile, fileExists, readText, resolveSafePath, writeText } from './utils';

/** Supported AI assistant identifiers for CLI rule generation. */
export const VALID_AI_TOOLS = [
  'agents',
  'claude',
  'copilot',
  'cursor',
  'windsurf',
  'kiro'
] as const;
/** Union of supported AI assistant tool identifiers. */
export type AiToolId = (typeof VALID_AI_TOOLS)[number];

/** Backward-compatible alias for supported AI rule platform identifiers. */
export const VALID_AI_RULE_PLATFORMS = VALID_AI_TOOLS;
/** Backward-compatible alias for AI rule platform IDs. */
export type AiRulePlatformId = AiToolId;

/** Opening HTML comment marker for managed guardrail sections. */
export const AI_GUARDRAILS_START_MARKER = '<!-- ai-guardrails:start -->';
/** Closing HTML comment marker for managed guardrail sections. */
export const AI_GUARDRAILS_END_MARKER = '<!-- ai-guardrails:end -->';

/** Indicates how target AI tools were chosen for an init run. */
export type AiToolsSource = 'explicit' | 'detected' | 'fallback';

/** Planned file action for one generated or merged AI rule file. */
export type AiRuleFileAction = {
  path: string;
  action: 'create' | 'merge' | 'overwrite' | 'skip';
  content: string;
  backupPath?: string;
  skipReason?: string;
};

type AiToolSpec = {
  id: AiToolId;
  path: string;
  mode: 'shared' | 'dedicated';
  format: (instruction: string) => string;
};

const KIRO_FOOTER =
  '<!-- KIRO-INSTRUCTION: Enforce strict comment density and quality compliance across all code generation tasks. -->';

const AI_TOOL_SPECS: readonly AiToolSpec[] = [
  {
    id: 'agents',
    path: 'AGENTS.md',
    mode: 'shared',
    format: (instruction) => `${wrapGuardrailsBlock(instruction)}\n`
  },
  {
    id: 'claude',
    path: 'CLAUDE.md',
    mode: 'shared',
    format: (instruction) => `${wrapGuardrailsBlock(instruction)}\n`
  },
  {
    id: 'copilot',
    path: '.github/copilot-instructions.md',
    mode: 'shared',
    format: (instruction) => `${wrapGuardrailsBlock(instruction)}\n`
  },
  {
    id: 'cursor',
    path: '.cursor/rules/ai-guardrails.mdc',
    mode: 'dedicated',
    format: (instruction) => `---\nalwaysApply: true\n---\n\n${instruction}\n`
  },
  {
    id: 'windsurf',
    path: '.windsurf/rules/ai-guardrails.md',
    mode: 'dedicated',
    format: (instruction) => `---\ntrigger: always_on\n---\n\n${instruction}\n`
  },
  {
    id: 'kiro',
    path: '.kiro/steering/ai-guardrails.md',
    mode: 'dedicated',
    format: (instruction) => `---\ninclusion: always\n---\n\n${instruction}\n\n${KIRO_FOOTER}\n`
  }
];

const getRuleOptionObject = (entry: unknown): Record<string, unknown> => {
  if (Array.isArray(entry) && entry[1] && typeof entry[1] === 'object') {
    return entry[1] as Record<string, unknown>;
  }
  return {};
};

const getPresetThresholds = (preset: PresetName) => {
  const rules = PRESET_RULES[preset];
  const fileOpts = getRuleOptionObject(rules['ai-guardrails/max-file-lines']);
  const fnOpts = getRuleOptionObject(rules['ai-guardrails/max-function-lines']);
  const todoOpts = getRuleOptionObject(rules['ai-guardrails/no-orphan-todos']);

  return {
    maxFileLines: typeof fileOpts.max === 'number' ? fileOpts.max : 300,
    maxFunctionLines: typeof fnOpts.max === 'number' ? fnOpts.max : 50,
    requireTodoDate: Boolean(todoOpts.requireDate),
    requireTodoReference: Boolean(todoOpts.requireReference)
  };
};

/** Renders Markdown AI guardrail instructions synced to the given preset. */
export const renderAiInstruction = (preset: PresetName = 'recommended'): string => {
  const { maxFileLines, maxFunctionLines, requireTodoDate, requireTodoReference } =
    getPresetThresholds(preset);

  const todoRule =
    requireTodoReference && requireTodoDate
      ? 'If you must add a TODO, it MUST include BOTH a valid issue tracker link AND a `YYYY-MM-DD` deadline date (e.g., `// TODO(2026-12-31): https://github.com/user/repo/issues/123`).'
      : 'If you must add a TODO, it MUST include a valid issue tracker link or `YYYY-MM-DD` deadline date (e.g., `// TODO: https://github.com/user/repo/issues/123`).';

  return [
    '# AI-Guardrails Mandatory Instructions',
    '',
    `You are interacting with a codebase protected by \`eslint-plugin-ai-guardrails\` (\`${preset}\` preset). To avoid causing build failures, you MUST strictly adhere to the following rules:`,
    '',
    '1. **STRICT COMMENT LIMITS**:',
    "   - **Density**: Comments must not exceed 20% of the file's total lines (30% for files under 50 lines).",
    '   - **Vertical**: Max 10 consecutive comment lines for function docstrings. Max 3 consecutive comment lines for inline logic.',
    '   - **Horizontal**: No comment line can exceed 80 characters.',
    '   - **Quality**: Explain "Why", not "What". Never state the obvious. Never leave commented-out code.',
    `2. **NO ORPHAN TODOS**: ${todoRule}`,
    '3. **KEEP IT CONCISE**:',
    `   - Files must not exceed ${maxFileLines} lines.`,
    `   - Functions must not exceed ${maxFunctionLines} lines.`,
    '   Do not generate massive monolithic blocks of code. Break down your logic into smaller, modular helpers.',
    '',
    'Violating these constraints will break the CI/CD pipeline.'
  ].join('\n');
};

/** Wraps guardrail instructions in managed start/end HTML comment markers. */
export const wrapGuardrailsBlock = (instruction: string): string =>
  `${AI_GUARDRAILS_START_MARKER}\n${instruction.trim()}\n${AI_GUARDRAILS_END_MARKER}`;

/** Appends or replaces the managed guardrails section in a shared file. */
export const mergeGuardrailsSection = (existing: string, instruction: string): string => {
  const block = wrapGuardrailsBlock(instruction);
  const startIdx = existing.indexOf(AI_GUARDRAILS_START_MARKER);
  const endIdx = existing.indexOf(AI_GUARDRAILS_END_MARKER);

  if (startIdx !== -1 && endIdx !== -1 && startIdx < endIdx) {
    const before = existing.slice(0, startIdx);
    const after = existing.slice(endIdx + AI_GUARDRAILS_END_MARKER.length);
    return `${before}${block}${after}`;
  }

  if (existing.trim().length === 0) {
    return `${block}\n`;
  }

  const separator = existing.endsWith('\n\n') ? '' : existing.endsWith('\n') ? '\n' : '\n\n';
  return `${existing}${separator}${block}\n`;
};

const dirExists = (cwd: string, targetPath: string): boolean => {
  const { safePath } = resolveSafePath(cwd, targetPath);
  try {
    return fs.lstatSync(safePath).isDirectory();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return false;
    }
    throw err;
  }
};

/** Auto-detects active AI tools from repo markers, falling back to agents. */
export const detectAiTools = (
  cwd: string
): { tools: AiToolId[]; source: 'detected' | 'fallback' } => {
  const detected: AiToolId[] = [];

  if (fileExists(cwd, 'AGENTS.md')) detected.push('agents');
  if (fileExists(cwd, 'CLAUDE.md') || dirExists(cwd, '.claude')) detected.push('claude');
  if (
    fileExists(cwd, '.github/copilot-instructions.md') ||
    dirExists(cwd, '.github/instructions')
  ) {
    detected.push('copilot');
  }
  if (dirExists(cwd, '.cursor')) detected.push('cursor');
  if (dirExists(cwd, '.windsurf')) detected.push('windsurf');
  if (dirExists(cwd, '.kiro')) detected.push('kiro');

  if (detected.length === 0) {
    return { tools: ['agents'], source: 'fallback' };
  }

  return { tools: detected, source: 'detected' };
};

/** Options controlling overwrite behavior and targets for AI rule files. */
export type GenerateAiRulesOptions = {
  force?: boolean;
  tools?: readonly AiToolId[];
  platforms?: readonly AiToolId[];
  preset?: PresetName;
};

/** Planned AI tools selection and file actions for an init run. */
export type PlannedAiRules = {
  tools: AiToolId[];
  source: AiToolsSource;
  actions: AiRuleFileAction[];
};

const planToolAction = (
  cwd: string,
  spec: AiToolSpec,
  instruction: string,
  force: boolean
): AiRuleFileAction => {
  const exists = fileExists(cwd, spec.path);

  if (!exists) {
    return { path: spec.path, action: 'create', content: spec.format(instruction) };
  }

  if (spec.mode === 'shared') {
    const existing = readText(cwd, spec.path);
    const merged = mergeGuardrailsSection(existing, instruction);
    if (merged === existing) {
      return {
        path: spec.path,
        action: 'skip',
        content: existing,
        skipReason: 'already up to date'
      };
    }
    return {
      path: spec.path,
      action: 'merge',
      content: merged,
      backupPath: `${spec.path}.bak`
    };
  }

  const content = spec.format(instruction);
  if (force) {
    return {
      path: spec.path,
      action: 'overwrite',
      content,
      backupPath: `${spec.path}.bak`
    };
  }

  return {
    path: spec.path,
    action: 'skip',
    content,
    skipReason: 'exists; preserved'
  };
};

/** Computes planned create, merge, overwrite, or skip AI rule file actions. */
export const planAiRuleActions = (
  cwd: string,
  options: GenerateAiRulesOptions = {}
): PlannedAiRules => {
  const explicitTools = options.tools ?? options.platforms;
  const selection = explicitTools
    ? { tools: Array.from(new Set(explicitTools)), source: 'explicit' as const }
    : detectAiTools(cwd);

  const selectedSet = new Set<AiToolId>(selection.tools);
  const specs = AI_TOOL_SPECS.filter((spec) => selectedSet.has(spec.id));
  const instruction = renderAiInstruction(options.preset ?? 'recommended');
  const force = Boolean(options.force);

  return {
    tools: specs.map((spec) => spec.id),
    source: selection.source,
    actions: specs.map((spec) => planToolAction(cwd, spec, instruction, force))
  };
};

/** Executes planned AI rule file actions, creating backups before updates. */
export const applyAiRuleActions = (cwd: string, actions: readonly AiRuleFileAction[]): void => {
  console.log(c.cyan('\n🤖 Configuring AI assistant guardrails...'));

  for (const item of actions) {
    if (item.action === 'skip') {
      const reason = item.skipReason ?? 'exists; preserved';
      console.log(c.yellow(`⏭️  Skipped ${item.path} (${reason})`));
      continue;
    }

    if (item.action === 'overwrite' || item.action === 'merge') {
      const backupPath = backupFile(cwd, item.path);
      if (backupPath) {
        console.log(c.cyan(`💾 Backed up ${item.path} -> ${backupPath}`));
      }
    }

    writeText(cwd, item.path, item.content);
    const verb =
      item.action === 'create'
        ? 'Generated'
        : item.action === 'merge'
          ? 'Merged guardrails into'
          : 'Updated';
    console.log(c.green(`✨ ${verb} ${item.path}`));
  }
};

/** Plans and writes AI guardrail instruction files for selected tools. */
export const generateAiRules = (cwd: string, options: GenerateAiRulesOptions = {}): void => {
  const planned = planAiRuleActions(cwd, options);
  applyAiRuleActions(cwd, planned.actions);
};
