import { c } from './colors';
import { backupFile, fileExists, writeText } from './utils';

const AI_INSTRUCTION = `
# AI-Guardrails Mandatory Instructions

You are interacting with a codebase protected by \`eslint-plugin-ai-guardrails\`. To avoid causing build failures, you MUST strictly adhere to the following rules:

1. **STRICT COMMENT LIMITS**: 
   - **Density**: Comments must not exceed 20% of the file's total lines (30% for files under 50 lines).
   - **Vertical**: Max 10 consecutive comment lines for function docstrings. Max 3 consecutive comment lines for inline logic.
   - **Horizontal**: No comment line can exceed 80 characters.
   - **Quality**: Explain "Why", not "What". Never state the obvious. Never leave commented-out code.
2. **NO ORPHAN TODOS**: If you must add a TODO, it MUST include a valid issue tracker link (e.g., \`// TODO: https://github.com/user/repo/issues/123\`).
3. **KEEP IT CONCISE**: 
   - Files must not exceed 300 lines.
   - Functions must not exceed 50 lines.
   Do not generate massive monolithic blocks of code. Break down your logic into smaller, modular helpers.

Violating these constraints will break the CI/CD pipeline.
`;

const KIRO_FOOTER = `
<!-- KIRO-INSTRUCTION: Enforce strict comment density and quality compliance across all code generation tasks. -->
`;

/** Supported CLI target identifiers for generated AI rule files. */
export const VALID_AI_RULE_PLATFORMS = ['windsurf', 'cursor', 'agents', 'kiro'] as const;

/** Union of supported AI assistant rule platform identifiers. */
export type AiRulePlatformId = (typeof VALID_AI_RULE_PLATFORMS)[number];

/** Descriptor for one generated AI assistant rule file target. */
export type AiRulePlatform = {
  id: AiRulePlatformId;
  name: string;
  content: string;
};

/** Target IDE and agent rule file paths and templates written by init. */
export const AI_RULE_PLATFORMS: readonly AiRulePlatform[] = [
  {
    id: 'windsurf',
    name: '.windsurf/rules/ai-guardrails.md',
    content: `---\ntrigger: always_on\n---${AI_INSTRUCTION}`
  },
  {
    id: 'cursor',
    name: '.cursor/rules/ai-guardrails.md',
    content: `---\nalwaysApply: true\n---${AI_INSTRUCTION}`
  },
  {
    id: 'agents',
    name: '.agents/rules/ai-guardrails.md',
    content: AI_INSTRUCTION.trim()
  },
  {
    id: 'kiro',
    name: '.kiro/steering/ai-guardrails.md',
    content: `---\ninclusion: always\n---${AI_INSTRUCTION}\n${KIRO_FOOTER}`
  }
];

/** Filters configured AI rule platforms by optional target IDs. */
export const getSelectedAiRulePlatforms = (
  platforms?: readonly AiRulePlatformId[]
): readonly AiRulePlatform[] => {
  if (!platforms) {
    return AI_RULE_PLATFORMS;
  }
  const selected = new Set<AiRulePlatformId>(platforms);
  return AI_RULE_PLATFORMS.filter((platform) => selected.has(platform.id));
};

/** Options controlling overwrite behavior and targets for AI rule files. */
export type GenerateAiRulesOptions = {
  force?: boolean;
  platforms?: readonly AiRulePlatformId[];
};

/** Writes AI guardrail instruction files for supported IDE rule locations. */
export const generateAiRules = (cwd: string, options: GenerateAiRulesOptions = {}): void => {
  console.log(c.cyan('\n🤖 Configuring AI assistant guardrails...'));

  for (const platform of getSelectedAiRulePlatforms(options.platforms)) {
    const exists = fileExists(cwd, platform.name);
    if (exists && !options.force) {
      console.log(c.yellow(`⏭️  Skipped existing ${platform.name} (pass --force to overwrite)`));
      continue;
    }

    if (exists && options.force) {
      const backupPath = backupFile(cwd, platform.name);
      if (backupPath) {
        console.log(c.cyan(`💾 Backed up ${platform.name} -> ${backupPath}`));
      }
    }

    writeText(cwd, platform.name, platform.content);
    console.log(c.green(`✨ Generated ${platform.name}`));
  }
};
