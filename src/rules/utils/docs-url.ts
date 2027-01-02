const RULE_DOCS_BASE_URL =
  'https://github.com/isaacnewton123/eslint-plugin-ai-guardrails/blob/main/docs/rules/';

/** Builds the canonical GitHub documentation URL for a plugin rule name. */
export const getRuleDocUrl = (ruleName: string): string =>
  `${RULE_DOCS_BASE_URL}${ruleName}.md`;
