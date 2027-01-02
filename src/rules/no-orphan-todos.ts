import { TSESLint, TSESTree } from '@typescript-eslint/utils';
import { getTodoInsertPosition } from './utils/comment-fix';
import { getRuleDocUrl } from './utils/docs-url';
import { resolveSourceCode } from './utils/source-code';

type Options = [
  {
    requireReference?: boolean;
    requireDate?: boolean;
    dateFormat?: 'YYYY-MM-DD';
    checkExpired?: boolean;
    referencePatterns?: string[];
    terms?: string[];
  }
];

type MessageIds =
  | 'orphanTodo'
  | 'expiredTodo'
  | 'addReferencePlaceholder'
  | 'addDatePlaceholder'
  | 'addReferenceAndDatePlaceholder';

const defaultOptions = {
  requireReference: true,
  requireDate: false,
  dateFormat: 'YYYY-MM-DD' as const,
  checkExpired: true,
  referencePatterns: [] as string[],
  terms: ['TODO', 'FIXME', 'HACK'] as string[]
};

const URL_PATTERN = /https?:\/\/[^\s)]+/iu;
const ISSUE_PATTERN = /#[0-9]+/u;
const TICKET_PATTERN = /\b[A-Z][A-Z0-9]+-[0-9]+\b/u;
const DATE_PATTERN = /\b\d{4}-\d{2}-\d{2}\b/u;

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

const compileTermsRegex = (terms: readonly string[]): RegExp => {
  const escaped = [...terms]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp);
  return new RegExp(`(?<![A-Za-z0-9_])(?:${escaped.join('|')})(?![A-Za-z0-9_])`, 'iu');
};

const compileReferencePatterns = (patterns: readonly string[]): RegExp[] =>
  patterns.map((pattern) => {
    try {
      return new RegExp(pattern, 'u');
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Invalid referencePatterns regex "${pattern}": ${reason}`);
    }
  });

const parseUtcDate = (value: string): Date | null => {
  if (!DATE_PATTERN.test(value)) {
    return null;
  }

  const [yearStr, monthStr, dayStr] = value.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  const matchesCalendar =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() + 1 === month &&
    date.getUTCDate() === day;

  return matchesCalendar ? date : null;
};

const buildTodoSuggestions = (
  comment: TSESTree.Comment,
  termMatch: RegExpExecArray,
  needsReference: boolean,
  needsDate: boolean
): TSESLint.ReportSuggestionArray<MessageIds> => {
  const insertPos = getTodoInsertPosition(
    comment,
    termMatch.index,
    termMatch[0].length
  );

  if (needsReference && needsDate) {
    return [
      {
        messageId: 'addReferenceAndDatePlaceholder',
        fix: (fixer) => fixer.insertTextAfterRange([insertPos, insertPos], '(YYYY-MM-DD) (#ISSUE)')
      }
    ];
  }

  if (needsDate) {
    return [
      {
        messageId: 'addDatePlaceholder',
        fix: (fixer) => fixer.insertTextAfterRange([insertPos, insertPos], '(YYYY-MM-DD)')
      }
    ];
  }

  return [
    {
      messageId: 'addReferencePlaceholder',
      fix: (fixer) => fixer.insertTextAfterRange([insertPos, insertPos], ' (#ISSUE)')
    }
  ];
};

const rule: TSESLint.RuleModule<MessageIds, Options> = {
  meta: {
    type: 'problem',
    hasSuggestions: true,
    docs: {
      description: 'Require TODO/FIXME/HACK comments to include a reference or deadline.',
      url: getRuleDocUrl('no-orphan-todos')
    },
    schema: [
      {
        type: 'object',
        properties: {
          requireReference: { type: 'boolean' },
          requireDate: { type: 'boolean' },
          dateFormat: { type: 'string', enum: ['YYYY-MM-DD'] },
          checkExpired: { type: 'boolean' },
          referencePatterns: {
            type: 'array',
            items: { type: 'string', minLength: 1 }
          },
          terms: {
            type: 'array',
            items: { type: 'string', minLength: 1 },
            minItems: 1
          }
        },
        additionalProperties: false
      }
    ],
    messages: {
      orphanTodo:
        'TODO comment without tracking reference or expiration date. AI often leaves orphan TODOs; please link an issue or add a deadline like TODO(2026-08-01) or TODO: https://...',
      expiredTodo:
        'TODO deadline {{date}} has expired. Please resolve this item or update the deadline.',
      addReferencePlaceholder:
        'Insert an issue reference placeholder (#ISSUE) after the TODO keyword.',
      addDatePlaceholder:
        'Insert a deadline placeholder (YYYY-MM-DD) after the TODO keyword.',
      addReferenceAndDatePlaceholder:
        'Insert deadline and issue reference placeholders after the TODO keyword.'
    }
  },
  defaultOptions: [defaultOptions],
  create(context) {
    const options = { ...defaultOptions, ...(context.options[0] ?? {}) };
    const sourceCode = resolveSourceCode(context);
    const termsRegex = compileTermsRegex(options.terms);
    const customRefRegexes = compileReferencePatterns(options.referencePatterns);

    return {
      Program() {
        const now = new Date();
        const todayUtcMs = Date.UTC(
          now.getUTCFullYear(),
          now.getUTCMonth(),
          now.getUTCDate()
        );

        for (const comment of sourceCode.getAllComments()) {
          const text = comment.value;
          const termMatch = termsRegex.exec(text);
          if (!termMatch) {
            continue;
          }

          const hasReference =
            URL_PATTERN.test(text) ||
            ISSUE_PATTERN.test(text) ||
            TICKET_PATTERN.test(text) ||
            customRefRegexes.some((pattern) => pattern.test(text));
          const dateMatch = text.match(DATE_PATTERN)?.[0];
          const parsedDate = dateMatch ? parseUtcDate(dateMatch) : null;

          const needsReference = options.requireReference && !hasReference;
          const needsDate = options.requireDate && parsedDate === null;

          if (needsReference || needsDate) {
            context.report({
              loc: comment.loc,
              messageId: 'orphanTodo',
              suggest: buildTodoSuggestions(comment, termMatch, needsReference, needsDate)
            });
          }

          if (
            parsedDate !== null &&
            options.checkExpired &&
            parsedDate.getTime() < todayUtcMs
          ) {
            context.report({
              loc: comment.loc,
              messageId: 'expiredTodo',
              data: { date: dateMatch as string }
            });
          }
        }
      }
    };
  }
};

/** ESLint rule requiring deferred task markers to carry a tracking link. */
export default rule;
