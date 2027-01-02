const RULE_DOCS_BASE_URL = 'https://eslint-ai-guardrails.vercel.app/docs/';

/** Builds the canonical documentation website URL for a plugin rule name. */
export const getRuleDocUrl = (ruleName: string): string => `${RULE_DOCS_BASE_URL}${ruleName}`;
