const RULE_DOCS_BASE_URL =
  'https://github.com/isaacnewton123/eslint-plugin-ai-guardrails/blob/main/docs/rules/';

export const getRuleDocUrl = (ruleName: string): string =>
  `${RULE_DOCS_BASE_URL}${ruleName}.md`;
