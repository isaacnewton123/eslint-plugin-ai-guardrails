import { Linter, Rule, RuleTester } from 'eslint';
import * as parser from '@typescript-eslint/parser';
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

const ruleTester = new RuleTester({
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

ruleTester.run('no-orphan-todos', rule as unknown as Rule.RuleModule, {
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
    },
    // Dated URL in tracked TODO does not trigger expiredTodo
    {
      code: '// TODO(#123): follow https://nextjs.org/blog/2025-10-21-upgrade-guide\nconst ok = true;'
    },
    // Bare historical prose date in tracked TODO does not trigger expiredTodo
    {
      code: '// TODO(#456): workaround for upstream regression introduced on 2025-05-01\nconst ok = true;'
    },
    // Future header deadline alongside earlier historical prose date passes
    {
      code: `// TODO(${FUTURE_DATE}): remove workaround added after 2024-01-15 outage\nconst ok = true;`
    },
    // Multiple structured deadline dates pass when latest valid deadline is in the future
    {
      code: `// TODO #123 due: 2024-01-01, extended until: ${FUTURE_DATE}\nconst ok = true;`
    },
    // Structured header date with issue inside parens and inline header date
    {
      code: `// TODO(#123, ${FUTURE_DATE}): clean up shim\nconst ok = true;`,
      options: [{ requireReference: true, requireDate: true }]
    },
    {
      code: `// TODO ${FUTURE_DATE}: clean up shim\nconst ok = true;`
    },
    // Explicit deadline label satisfies requireDate
    {
      code: `// TODO #123 due: ${FUTURE_DATE}\nconst ok = true;`,
      options: [{ requireReference: true, requireDate: true }]
    },
    // Default location: "start" ignores mid-sentence uppercase TODO/FIXME/HACK
    {
      code: '// Explain how TODO items are tracked\nconst ok = true;'
    },
    {
      code: '/* Discuss FIXME and HACK conventions in prose */\nconst ok = true;'
    },
    // ignore option skips matching comments even when starting with TODO:
    {
      code: '// TODO(generated): skip me\nconst ok = true;',
      options: [{ ignore: ['^\\s*TODO\\(generated\\)'] }]
    }
  ],
  invalid: [
    // No reference (line comment) — default either mode offers both suggestions
    {
      code: '// TODO implement this later\nconst x = 1;',
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addReferencePlaceholder',
              output: '// TODO (#ISSUE) implement this later\nconst x = 1;'
            },
            {
              messageId: 'addDatePlaceholder',
              output: '// TODO(YYYY-MM-DD) implement this later\nconst x = 1;'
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
            },
            {
              messageId: 'addDatePlaceholder',
              output: '// HACK(YYYY-MM-DD): quick workaround\nconst x = 1;'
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
            },
            {
              messageId: 'addDatePlaceholder',
              output: '/* TODO(YYYY-MM-DD): refactor this */\nconst x = 1;'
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
    // Invalid date format (MM-DD-YYYY instead of YYYY-MM-DD) — clean spacing after existing parens
    {
      code: '// TODO(12-01-2026): fix this\nconst x = 1;',
      options: [{ requireReference: false, requireDate: true }],
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addDatePlaceholder',
              output: '// TODO(12-01-2026) (YYYY-MM-DD): fix this\nconst x = 1;'
            }
          ]
        }
      ]
    },
    // Both required, only future date present -> inserts reference after existing parens
    {
      code: `// TODO(${FUTURE_DATE}): fix caching\nconst x = 1;`,
      options: [{ requireReference: true, requireDate: true }],
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addReferencePlaceholder',
              output: `// TODO(${FUTURE_DATE}) (#ISSUE): fix caching\nconst x = 1;`
            }
          ]
        }
      ]
    },
    // Both required, only parenthesized issue present -> inserts date after existing parens
    {
      code: '// TODO(#123): fix caching\nconst x = 1;',
      options: [{ requireReference: true, requireDate: true }],
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addDatePlaceholder',
              output: '// TODO(#123) (YYYY-MM-DD): fix caching\nconst x = 1;'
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
            },
            {
              messageId: 'addDatePlaceholder',
              output: '// todo(YYYY-MM-DD): fix later\nconst x = 1;'
            }
          ]
        }
      ]
    },
    // Invalid date (Feb 30) — clean spacing after existing parens
    {
      code: '// TODO(2026-02-30): impossible date\nconst x = 1;',
      options: [{ requireReference: false, requireDate: true }],
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addDatePlaceholder',
              output: '// TODO(2026-02-30) (YYYY-MM-DD): impossible date\nconst x = 1;'
            }
          ]
        }
      ]
    },
    // Orphan TODO with bare historical prose date reports orphanTodo only (not expiredTodo)
    {
      code: '// TODO: workaround for Safari bug from 2025-03-15\nconst x = 1;',
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addReferencePlaceholder',
              output: '// TODO (#ISSUE): workaround for Safari bug from 2025-03-15\nconst x = 1;'
            },
            {
              messageId: 'addDatePlaceholder',
              output: '// TODO(YYYY-MM-DD): workaround for Safari bug from 2025-03-15\nconst x = 1;'
            }
          ]
        }
      ]
    },
    // Expired header date reports expiredTodo with extendDeadline and removeExpiredTodo suggestions
    {
      code: `// TODO(${PAST_DATE}) PROJ-12: remove shim\nconst x = 1;`,
      errors: [
        {
          messageId: 'expiredTodo',
          data: { date: PAST_DATE },
          suggestions: [
            {
              messageId: 'extendDeadline',
              output: '// TODO(YYYY-MM-DD) PROJ-12: remove shim\nconst x = 1;'
            },
            {
              messageId: 'removeExpiredTodo',
              output: 'const x = 1;'
            }
          ]
        }
      ]
    },
    // Expired explicit deadline label reports expiredTodo with suggestions
    {
      code: `// TODO #123 due: ${PAST_DATE}\nconst x = 1;`,
      errors: [
        {
          messageId: 'expiredTodo',
          data: { date: PAST_DATE },
          suggestions: [
            {
              messageId: 'extendDeadline',
              output: '// TODO #123 due: YYYY-MM-DD\nconst x = 1;'
            },
            {
              messageId: 'removeExpiredTodo',
              output: 'const x = 1;'
            }
          ]
        }
      ]
    },
    // Expired block comment offers valid extendDeadline and removeExpiredTodo suggestions
    {
      code: `/* TODO(${PAST_DATE}) #12: remove shim */\nconst x = 1;`,
      errors: [
        {
          messageId: 'expiredTodo',
          data: { date: PAST_DATE },
          suggestions: [
            {
              messageId: 'extendDeadline',
              output: '/* TODO(YYYY-MM-DD) #12: remove shim */\nconst x = 1;'
            },
            {
              messageId: 'removeExpiredTodo',
              output: 'const x = 1;'
            }
          ]
        }
      ]
    },
    // Multiple structured deadlines all in the past report the latest expired deadline
    {
      code: `// TODO #123 due: 2024-01-01 until: ${PAST_DATE}\nconst x = 1;`,
      errors: [
        {
          messageId: 'expiredTodo',
          data: { date: PAST_DATE },
          suggestions: [
            {
              messageId: 'extendDeadline',
              output: '// TODO #123 due: 2024-01-01 until: YYYY-MM-DD\nconst x = 1;'
            },
            {
              messageId: 'removeExpiredTodo',
              output: 'const x = 1;'
            }
          ]
        }
      ]
    },
    // location: "anywhere" flags mid-sentence uppercase TODO
    {
      code: '// Explain how TODO items are tracked\nconst x = 1;',
      options: [{ location: 'anywhere' }],
      errors: [
        {
          messageId: 'orphanTodo',
          suggestions: [
            {
              messageId: 'addReferencePlaceholder',
              output: '// Explain how TODO (#ISSUE) items are tracked\nconst x = 1;'
            },
            {
              messageId: 'addDatePlaceholder',
              output: '// Explain how TODO(YYYY-MM-DD) items are tracked\nconst x = 1;'
            }
          ]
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
              output: `// TODO(${FUTURE_DATE}) (#ISSUE): fix this\nconst x = 1;`
            }
          ]
        }
      ]
    },
    // Explicit requireDate: true alone rejects reference-only TODO with evergreen hint
    {
      code: '// TODO #42: fix this\nconst x = 1;',
      options: [{ requireDate: true }],
      errors: [
        {
          messageId: 'orphanTodo',
          data: {
            requirement: 'a YYYY-MM-DD expiration date',
            hint: 'add a deadline like TODO(YYYY-MM-DD)'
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
            },
            {
              messageId: 'addDatePlaceholder',
              output: '// hack(YYYY-MM-DD): quick workaround\nconst x = 1;'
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
            },
            {
              messageId: 'addDatePlaceholder',
              output: '/*\n * fixme(YYYY-MM-DD): clean up\n */\nconst x = 1;'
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
            },
            {
              messageId: 'addDatePlaceholder',
              output: '// @todo(YYYY-MM-DD): replace stub\nconst x = 1;'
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

  it('throws a clear error on invalid ignore regex', () => {
    const linter = new Linter({ configType: 'flat' });

    expect(() =>
      linter.verify(
        '// TODO #1\nconst x = 1;',
        [createFlatConfig(['error', { ignore: ['[invalid'] }])],
        { filename: 'sample.ts' }
      )
    ).toThrow(/Invalid ignore regex/i);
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
    expect(result.messages[0].suggestions).toHaveLength(2);
  });
});
