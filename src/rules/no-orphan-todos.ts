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

type RequirementMode = 'either' | 'reference' | 'date' | 'both' | 'none';

type TermMatch = {
  index: number;
  length: number;
};

type CompiledTermsMatcher = {
  exactRegex: RegExp;
  leadingTagRegex: RegExp;
};

const defaultOptions = {
  dateFormat: 'YYYY-MM-DD' as const,
  checkExpired: true,
  referencePatterns: [] as string[],
  terms: ['TODO', 'FIXME', 'HACK'] as string[]
};

const URL_PATTERN = /https?:\/\/[^\s)]+/iu;
const ISSUE_PATTERN = /#[0-9]+/u;
const TICKET_PATTERN = /\b[A-Z][A-Z0-9]+-[0-9]+\b/u;
const OWNER_PATTERN = /\(@[A-Za-z][A-Za-z0-9_-]*\)/u;
const DATE_PATTERN = /\b\d{4}-\d{2}-\d{2}\b/u;

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

const compileTermsMatcher = (terms: readonly string[]): CompiledTermsMatcher => {
  const escaped = [...terms]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp);
  const pattern = escaped.join('|');
  return {
    exactRegex: new RegExp(`(?<![A-Za-z0-9_])(?:${pattern})(?![A-Za-z0-9_])`, 'u'),
    leadingTagRegex: new RegExp(`^([ \\t]*(?:\\*+[ \\t]*)?)(${pattern})(?=[ \\t]*[:(])`, 'imu')
  };
};

const matchTodoTerm = (text: string, matcher: CompiledTermsMatcher): TermMatch | null => {
  const exactMatch = matcher.exactRegex.exec(text);
  if (exactMatch) {
    return { index: exactMatch.index, length: exactMatch[0].length };
  }

  const tagMatch = matcher.leadingTagRegex.exec(text);
  if (tagMatch) {
    return { index: tagMatch.index + tagMatch[1].length, length: tagMatch[2].length };
  }

  return null;
};

const resolveRequirementMode = (rawOption: Options[0] | undefined): RequirementMode => {
  const hasRef = rawOption?.requireReference !== undefined;
  const hasDate = rawOption?.requireDate !== undefined;
  if (!hasRef && !hasDate) {
    return 'either';
  }
  const reqRef = rawOption?.requireReference ?? false;
  const reqDate = rawOption?.requireDate ?? false;
  if (reqRef && reqDate) return 'both';
  if (reqRef) return 'reference';
  if (reqDate) return 'date';
  return 'none';
};

const ORPHAN_MESSAGE_DATA: Record<
  Exclude<RequirementMode, 'none'>,
  { requirement: string; hint: string }
> = {
  either: {
    requirement: 'a tracking reference or expiration date',
    hint: 'link an issue (e.g. #123, ENG-412, https://...) or add a deadline like TODO(2026-08-01)'
  },
  reference: {
    requirement: 'a tracking reference',
    hint: 'link an issue (e.g. #123, ENG-412, or https://...)'
  },
  date: {
    requirement: 'a YYYY-MM-DD expiration date',
    hint: 'add a deadline like TODO(2026-08-01)'
  },
  both: {
    requirement: 'both a tracking reference and a YYYY-MM-DD expiration date',
    hint: 'link an issue and add a deadline like TODO(2026-08-01) #123'
  }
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
  termMatch: TermMatch,
  needsReference: boolean,
  needsDate: boolean
): TSESLint.ReportSuggestionArray<MessageIds> => {
  const insertPos = getTodoInsertPosition(
    comment,
    termMatch.index,
    termMatch.length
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

const inspectTodoComment = (
  comment: TSESTree.Comment,
  termsMatcher: CompiledTermsMatcher,
  customRefRegexes: readonly RegExp[],
  mode: RequirementMode,
  checkExpired: boolean,
  todayUtcMs: number,
  context: TSESLint.RuleContext<MessageIds, Options>
): void => {
  const text = comment.value;
  const termMatch = matchTodoTerm(text, termsMatcher);
  if (!termMatch) {
    return;
  }

  const hasReference =
    URL_PATTERN.test(text) ||
    ISSUE_PATTERN.test(text) ||
    TICKET_PATTERN.test(text) ||
    OWNER_PATTERN.test(text) ||
    customRefRegexes.some((pattern) => pattern.test(text));
  const dateMatch = text.match(DATE_PATTERN)?.[0];
  const parsedDate = dateMatch ? parseUtcDate(dateMatch) : null;
  const hasDate = parsedDate !== null;

  const missingInEither = mode === 'either' && !hasReference && !hasDate;
  const needsReference =
    missingInEither || ((mode === 'reference' || mode === 'both') && !hasReference);
  const needsDate = (mode === 'date' || mode === 'both') && !hasDate;

  if (mode !== 'none' && (needsReference || needsDate)) {
    context.report({
      loc: comment.loc,
      messageId: 'orphanTodo',
      data: ORPHAN_MESSAGE_DATA[mode],
      suggest: buildTodoSuggestions(comment, termMatch, needsReference, needsDate)
    });
  }

  if (parsedDate !== null && checkExpired && parsedDate.getTime() < todayUtcMs) {
    context.report({
      loc: comment.loc,
      messageId: 'expiredTodo',
      data: { date: dateMatch as string }
    });
  }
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
        'TODO comment is missing {{requirement}}. AI often leaves orphan TODOs; please {{hint}}.',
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
    const rawOption = context.options[0];
    const options = { ...defaultOptions, ...(rawOption ?? {}) };
    const mode = resolveRequirementMode(rawOption);
    const sourceCode = resolveSourceCode(context);
    const termsMatcher = compileTermsMatcher(options.terms);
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
          inspectTodoComment(
            comment,
            termsMatcher,
            customRefRegexes,
            mode,
            options.checkExpired,
            todayUtcMs,
            context
          );
        }
      }
    };
  }
};

export default rule;
