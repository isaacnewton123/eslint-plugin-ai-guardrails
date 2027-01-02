import { Linter } from 'eslint';
import * as parser from '@typescript-eslint/parser';
import { TSESLint } from '@typescript-eslint/utils';
import rule from '../src/rules/no-orphan-todos';

const formatUtcDate = (offsetDays: number): string => {
  const now = new Date();
  const utc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetDays)
  );
  const year = String(utc.getUTCFullYear());
  const month = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utc.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const TODAY_DATE = formatUtcDate(0);
const FUTURE_DATE = formatUtcDate(30);
const PAST_DATE = formatUtcDate(-1);

const ruleTester = new TSESLint.RuleTester({
  languageOptions: {
    parser
  }
});

const createFlatConfig = (ruleConfig: Linter.RuleEntry): Linter.FlatConfig =>
  ({
    files: ['**/*.ts'],
    languageOptions: {
      parser
    },
    plugins: {
      'ai-guardrails': {
        rules: {
          'no-orphan-todos': rule
        }
      }
    },
    rules: {
      'ai-guardrails/no-orphan-todos': ruleConfig
    }
  }) as unknown as Linter.FlatConfig;

ruleTester.run('no-orphan-todos', rule, {
  valid: [
    // URL reference
    {
      code: '// TODO: https://github.com/user/repo/issues/42\nconst ok = true;'
    },
    // Future date with requireDate
    {
      code: `// FIXME(${FUTURE_DATE}): handle edge case\nconst ok = true;`,
      options: [{ requireReference: false, requireDate: true }]
    },
    // Today's UTC date is not expired
    {
      code: `// TODO(${TODAY_DATE}) #12: due today\nconst ok = true;`,
      options: [{ requireReference: true, requireDate: true }]
    },
    // Past date allowed when checkExpired is false
    {
      code: `// TODO(${PAST_DATE}) #12: legacy deadline\nconst ok = true;`,
      options: [{ requireReference: true, requireDate: true, checkExpired: false }]
    },
    // Issue reference
    {
      code: '/* HACK #321 */\nconst ok = true;'
    },
    // Jira / Linear ticket key references accepted by default
    {
      code: '// TODO PROJ-123: migrate billing webhook\nconst ok = true;'
    },
    {
      code: '/* FIXME ENG-42: remove fallback branch */\nconst ok = true;'
    },
    // Custom referencePatterns
    {
      code: '// TODO RFC99: replace temporary parser\nconst ok = true;',
      options: [{ referencePatterns: ['\\bRFC[0-9]+\\b'] }]
    },
    // Custom terms ignores non-configured terms
    {
      code: '// TODO: ignored when terms excludes TODO\nconst ok = true;',
      options: [{ terms: ['NOTE'] }]
    },
    // Block comment with URL
    {
      code: '/* TODO https://jira.company.com/browse/PROJ-123 */\nconst a = 1;'
    },
    // Date + reference together
    {
      code: `// TODO(${FUTURE_DATE}) #42: migrate to v2\nconst ok = true;`,
      options: [{ requireReference: true, requireDate: true }]
    },
    // Not a TODO comment — should not trigger
    {
      code: '// This is a regular comment\nconst ok = true;'
    },
    // TODO with both URL and future date
    {
      code: `// FIXME(${FUTURE_DATE}): https://github.com/org/repo/issues/99\nconst a = 1;`,
      options: [{ requireReference: true, requireDate: true }]
    },
    // Default mode accepts a valid future YYYY-MM-DD deadline without a reference
    {
      code: `// HACK(${FUTURE_DATE}): temporary workaround for upstream bug\nconst ok = true;`
    },
    {
      code: `// TODO(${FUTURE_DATE}): remove legacy fallback\nconst ok = true;`
    },
    // Owner tag reference accepted by default
    {
      code: '// TODO(@alice): clean up feature flag\nconst ok = true;'
    },
    // Lowercase prose containing "hack" or "todo" is not flagged
    {
      code: '// This is a temporary hack for Safari 17 flexbox rounding\nconst ok = true;'
    },
    {
      code: '// We had to hack around the browser bug\nconst ok = true;'
    },
    // requireReference false, requireDate false — everything is valid
    {
      code: '// TODO do something\nconst a = 1;',
      options: [{ requireReference: false, requireDate: false }]
    }
  ],
  invalid: [
    // No reference (line comment)
    {
      code: '// TODO implement this later\nconst x = 1;',
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addReferencePlaceholder',
              output: '// TODO (#ISSUE) implement this later\nconst x = 1;'
            }
          ]
        }
      ]
    },
    // No date when required
    {
      code: '// FIXME with no date\nconst x = 1;',
      options: [{ requireReference: false, requireDate: true }],
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addDatePlaceholder',
              output: '// FIXME(YYYY-MM-DD) with no date\nconst x = 1;'
            }
          ]
        }
      ]
    },
    // HACK without reference
    {
      code: '// HACK: quick workaround\nconst x = 1;',
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addReferencePlaceholder',
              output: '// HACK (#ISSUE): quick workaround\nconst x = 1;'
            }
          ]
        }
      ]
    },
    // Block comment without reference
    {
      code: '/* TODO: refactor this */\nconst x = 1;',
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addReferencePlaceholder',
              output: '/* TODO (#ISSUE): refactor this */\nconst x = 1;'
            }
          ]
        }
      ]
    },
    // Block comment missing both reference and date
    {
      code: '/* FIXME: clean up */\nconst x = 1;',
      options: [{ requireReference: true, requireDate: true }],
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addReferenceAndDatePlaceholder',
              output: '/* FIXME(YYYY-MM-DD) (#ISSUE): clean up */\nconst x = 1;'
            }
          ]
        }
      ]
    },
    // Invalid date format (MM-DD-YYYY instead of YYYY-MM-DD)
    {
      code: '// TODO(12-01-2026): fix this\nconst x = 1;',
      options: [{ requireReference: false, requireDate: true }],
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addDatePlaceholder',
              output: '// TODO(YYYY-MM-DD)(12-01-2026): fix this\nconst x = 1;'
            }
          ]
        }
      ]
    },
    // Both required, only future date present -> suggests reference placeholder
    {
      code: `// TODO(${FUTURE_DATE}): fix this\nconst x = 1;`,
      options: [{ requireReference: true, requireDate: true }],
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addReferencePlaceholder',
              output: `// TODO (#ISSUE)(${FUTURE_DATE}): fix this\nconst x = 1;`
            }
          ]
        }
      ]
    },
    // Case-insensitive: lowercase todo
    {
      code: '// todo: fix later\nconst x = 1;',
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addReferencePlaceholder',
              output: '// todo (#ISSUE): fix later\nconst x = 1;'
            }
          ]
        }
      ]
    },
    // Invalid date (Feb 30)
    {
      code: '// TODO(2026-02-30): impossible date\nconst x = 1;',
      options: [{ requireReference: false, requireDate: true }],
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addDatePlaceholder',
              output: '// TODO(YYYY-MM-DD)(2026-02-30): impossible date\nconst x = 1;'
            }
          ]
        }
      ]
    },
    // Expired date reports expiredTodo even when requireDate is false
    {
      code: `// TODO(${PAST_DATE}) PROJ-12: remove shim\nconst x = 1;`,
      errors: [
        {
          messageId: 'expiredTodo',
          data: { date: PAST_DATE }
        }
      ]
    },
    // Explicit requireReference: true rejects date-only TODO with reference-specific message
    {
      code: `// TODO(${FUTURE_DATE}): fix this\nconst x = 1;`,
      options: [{ requireReference: true, requireDate: false }],
      errors: [
        {
          messageId: 'orphanTodo',
          data: {
            requirement: 'a tracking reference',
            hint: 'link an issue (e.g. #123, ENG-412, or https://...)'
          },
          suggestions: [
            {
              messageId: 'addReferencePlaceholder',
              output: `// TODO (#ISSUE)(${FUTURE_DATE}): fix this\nconst x = 1;`
            }
          ]
        }
      ]
    },
    // Explicit requireDate: true alone rejects reference-only TODO with date-specific message
    {
      code: '// TODO #42: fix this\nconst x = 1;',
      options: [{ requireDate: true }],
      errors: [
        {
          messageId: 'orphanTodo',
          data: {
            requirement: 'a YYYY-MM-DD expiration date',
            hint: 'add a deadline like TODO(2026-08-01)'
          },
          suggestions: [
            {
              messageId: 'addDatePlaceholder',
              output: '// TODO(YYYY-MM-DD) #42: fix this\nconst x = 1;'
            }
          ]
        }
      ]
    },
    // Leading lowercase tag with punctuation is still caught
    {
      code: '// hack: quick workaround\nconst x = 1;',
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addReferencePlaceholder',
              output: '// hack (#ISSUE): quick workaround\nconst x = 1;'
            }
          ]
        }
      ]
    },
    {
      code: '/*\n * fixme: clean up\n */\nconst x = 1;',
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addReferencePlaceholder',
              output: '/*\n * fixme (#ISSUE): clean up\n */\nconst x = 1;'
            }
          ]
        }
      ]
    },
    // Custom terms matches configured terms including regex metacharacters
    {
      code: '// @todo: replace stub\nconst x = 1;',
      options: [{ terms: ['@todo'] }],
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addReferencePlaceholder',
              output: '// @todo (#ISSUE): replace stub\nconst x = 1;'
            }
          ]
        }
      ]
    }
  ]
});

describe('no-orphan-todos validation and non-destructive fix behavior', () => {
  it('throws a clear error on invalid referencePatterns regex', () => {
    const linter = new Linter({ configType: 'flat' });

    expect(() =>
      linter.verify(
        '// TODO #1\nconst x = 1;',
        [createFlatConfig(['error', { referencePatterns: ['[invalid'] }])],
        { filename: 'sample.ts' }
      )
    ).toThrow(/Invalid referencePatterns regex/i);
  });

  it('does not auto-modify files during eslint --fix (verifyAndFix)', () => {
    const linter = new Linter({ configType: 'flat' });
    const code = '// TODO implement this later\nconst x = 1;';
    const result = linter.verifyAndFix(code, [createFlatConfig('error')], {
      filename: 'sample.ts'
    });

    expect(result.fixed).toBe(false);
    expect(result.output).toBe(code);
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].suggestions).toHaveLength(1);
  });
});
