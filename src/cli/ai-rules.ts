import fs from 'node:fs';
import { PRESET_RULES, type PresetName, VALID_PRESETS } from '../configs/presets';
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
  formatLegacy?: (instruction: string) => string;
};

const KIRO_FOOTER =
  '<!-- KIRO-INSTRUCTION: Enforce strict comment density and quality compliance across all code generation tasks. -->';

const formatShared = (instruction: string): string => `${wrapGuardrailsBlock(instruction)}\n`;

const dedicatedSpec = (
  id: AiToolId,
  path: string,
  frontmatter: string,
  footer = ''
): AiToolSpec => ({
  id,
  path,
  mode: 'dedicated',
  format: (instruction) => `${frontmatter}\n\n${wrapGuardrailsBlock(instruction)}${footer}\n`,
  formatLegacy: (instruction) => `${frontmatter}\n\n${instruction}${footer}\n`
});

const AI_TOOL_SPECS: readonly AiToolSpec[] = [
  { id: 'agents', path: 'AGENTS.md', mode: 'shared', format: formatShared },
  { id: 'claude', path: 'CLAUDE.md', mode: 'shared', format: formatShared },
  { id: 'copilot', path: '.github/copilot-instructions.md', mode: 'shared', format: formatShared },
  dedicatedSpec('cursor', '.cursor/rules/ai-guardrails.mdc', '---\nalwaysApply: true\n---'),
  dedicatedSpec('windsurf', '.windsurf/rules/ai-guardrails.md', '---\ntrigger: always_on\n---'),
  dedicatedSpec(
    'kiro',
    '.kiro/steering/ai-guardrails.md',
    '---\ninclusion: always\n---',
    `\n\n${KIRO_FOOTER}`
  )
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
  preset?: PresetName;
};

/** Planned AI tools selection and file actions for an init run. */
export type PlannedAiRules = {
  tools: AiToolId[];
  source: AiToolsSource;
  actions: AiRuleFileAction[];
};

const hasManagedMarkers = (content: string): boolean => {
  const startIdx = content.indexOf(AI_GUARDRAILS_START_MARKER);
  const endIdx = content.indexOf(AI_GUARDRAILS_END_MARKER);
  return startIdx !== -1 && endIdx !== -1 && startIdx < endIdx;
};

const matchesUnmodifiedLegacyDedicated = (spec: AiToolSpec, existing: string): boolean => {
  if (!spec.formatLegacy) return false;
  const normalized = existing.replace(/\r\n/g, '\n');
  return VALID_PRESETS.some(
    (preset) => spec.formatLegacy?.(renderAiInstruction(preset)) === normalized
  );
};

const planDedicatedToolAction = (
  spec: AiToolSpec,
  existing: string,
  instruction: string,
  force: boolean
): AiRuleFileAction => {
  if (hasManagedMarkers(existing)) {
    const merged = mergeGuardrailsSection(existing, instruction);
    if (merged === existing) {
      return {
        path: spec.path,
        action: 'skip',
        content: existing,
        skipReason: 'already up to date'
      };
    }
    return { path: spec.path, action: 'merge', content: merged, backupPath: `${spec.path}.bak` };
  }

  const content = spec.format(instruction);
  if (matchesUnmodifiedLegacyDedicated(spec, existing)) {
    return { path: spec.path, action: 'merge', content, backupPath: `${spec.path}.bak` };
  }

  if (force) {
    return { path: spec.path, action: 'overwrite', content, backupPath: `${spec.path}.bak` };
  }

  return { path: spec.path, action: 'skip', content, skipReason: 'exists; preserved' };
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

  const existing = readText(cwd, spec.path);
  if (spec.mode === 'shared') {
    const merged = mergeGuardrailsSection(existing, instruction);
    if (merged === existing) {
      return {
        path: spec.path,
        action: 'skip',
        content: existing,
        skipReason: 'already up to date'
      };
    }
    return { path: spec.path, action: 'merge', content: merged, backupPath: `${spec.path}.bak` };
  }

  return planDedicatedToolAction(spec, existing, instruction, force);
};

/** Computes planned create, merge, overwrite, or skip AI rule file actions. */
export const planAiRuleActions = (
  cwd: string,
  options: GenerateAiRulesOptions = {}
): PlannedAiRules => {
  const selection = options.tools
    ? { tools: Array.from(new Set(options.tools)), source: 'explicit' as const }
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
