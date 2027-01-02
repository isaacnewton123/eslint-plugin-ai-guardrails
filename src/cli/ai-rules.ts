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

/** Target IDE and agent rule file paths and templates written by init. */
export const AI_RULE_PLATFORMS = [
  {
    name: '.windsurf/rules/ai-guardrails.md',
    content: `---\ntrigger: always_on\n---${AI_INSTRUCTION}`
  },
  {
    name: '.cursor/rules/ai-guardrails.md',
    content: `---\nalwaysApply: true\n---${AI_INSTRUCTION}`
  },
  {
    name: '.agents/rules/ai-guardrails.md',
    content: AI_INSTRUCTION.trim()
  },
  {
    name: '.kiro/steering/ai-guardrails.md',
    content: `---\ninclusion: always\n---${AI_INSTRUCTION}\n${KIRO_FOOTER}`
  }
];

/** Options controlling overwrite behavior when writing AI rule files. */
export type GenerateAiRulesOptions = {
  force?: boolean;
};

/** Writes AI guardrail instruction files for supported IDE rule locations. */
export const generateAiRules = (cwd: string, options: GenerateAiRulesOptions = {}): void => {
  console.log(c.cyan('\n🤖 Configuring AI assistant guardrails...'));

  for (const platform of AI_RULE_PLATFORMS) {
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
