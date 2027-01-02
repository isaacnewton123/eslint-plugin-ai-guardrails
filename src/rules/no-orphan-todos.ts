import { TSESLint, TSESTree } from '@typescript-eslint/utils';
import { getCommentRemovalRange, getTodoInsertPosition } from './utils/comment-fix';
import { getRuleDocUrl } from './utils/docs-url';
import { resolveSourceCode } from './utils/source-code';
import {
  compileRegexList,
  compileTermsMatcher,
  extractDeadlineDates,
  matchTodoTerm,
  selectEffectiveDeadline,
  URL_PATTERN,
  type CompiledTermsMatcher,
  type DeadlineMatch,
  type TermMatch,
  type TodoLocation
} from './utils/todo-deadlines';

type Options = [
  {
    requireReference?: boolean;
    requireDate?: boolean;
    dateFormat?: 'YYYY-MM-DD';
    checkExpired?: boolean;
    referencePatterns?: string[];
    terms?: string[];
    location?: TodoLocation;
    ignore?: string[];
  }
];

type MessageIds =
  | 'orphanTodo'
  | 'expiredTodo'
  | 'addReferencePlaceholder'
  | 'addDatePlaceholder'
  | 'addReferenceAndDatePlaceholder'
  | 'extendDeadline'
  | 'removeExpiredTodo';

type RequirementMode = 'either' | 'reference' | 'date' | 'both' | 'none';

type CompiledTodoConfig = {
  termsMatcher: CompiledTermsMatcher;
  customRefRegexes: readonly RegExp[];
  ignoreRegexes: readonly RegExp[];
  location: TodoLocation;
  mode: RequirementMode;
  checkExpired: boolean;
};

const defaultOptions = {
  dateFormat: 'YYYY-MM-DD' as const,
  checkExpired: true,
  referencePatterns: [] as string[],
  terms: ['TODO', 'FIXME', 'HACK'] as string[],
  location: 'start' as TodoLocation,
  ignore: [] as string[]
};

const ISSUE_PATTERN = /#[0-9]+/u;
const TICKET_PATTERN = /\b[A-Z][A-Z0-9]+-[0-9]+\b/u;
const OWNER_PATTERN = /\(@[A-Za-z][A-Za-z0-9_-]*\)/u;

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
    hint: 'link an issue (e.g. #123, ENG-412, https://...) or add a deadline like TODO(YYYY-MM-DD)'
  },
  reference: {
    requirement: 'a tracking reference',
    hint: 'link an issue (e.g. #123, ENG-412, or https://...)'
  },
  date: {
    requirement: 'a YYYY-MM-DD expiration date',
    hint: 'add a deadline like TODO(YYYY-MM-DD)'
  },
  both: {
    requirement: 'both a tracking reference and a YYYY-MM-DD expiration date',
    hint: 'link an issue and add a deadline like TODO(YYYY-MM-DD) #123'
  }
};

const buildTodoSuggestions = (
  comment: TSESTree.Comment,
  termMatch: TermMatch,
  missingInEither: boolean,
  needsReference: boolean,
  needsDate: boolean
): TSESLint.ReportSuggestionArray<MessageIds> => {
  const insertPos = getTodoInsertPosition(comment, termMatch.index, termMatch.length);
  const afterKeywordPos = comment.range[0] + 2 + termMatch.index + termMatch.length;
  const datePrefix = insertPos > afterKeywordPos ? ' ' : '';

  if (missingInEither) {
    return [
      {
        messageId: 'addReferencePlaceholder',
        fix: (fixer) => fixer.insertTextAfterRange([insertPos, insertPos], ' (#ISSUE)')
      },
      {
        messageId: 'addDatePlaceholder',
        fix: (fixer) =>
          fixer.insertTextAfterRange([insertPos, insertPos], `${datePrefix}(YYYY-MM-DD)`)
      }
    ];
  }

  if (needsReference && needsDate) {
    return [
      {
        messageId: 'addReferenceAndDatePlaceholder',
        fix: (fixer) =>
          fixer.insertTextAfterRange([insertPos, insertPos], `${datePrefix}(YYYY-MM-DD) (#ISSUE)`)
      }
    ];
  }

  if (needsDate) {
    return [
      {
        messageId: 'addDatePlaceholder',
        fix: (fixer) =>
          fixer.insertTextAfterRange([insertPos, insertPos], `${datePrefix}(YYYY-MM-DD)`)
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

const buildExpiredSuggestions = (
  sourceCode: TSESLint.SourceCode,
  comment: TSESTree.Comment,
  expiredDeadline: DeadlineMatch
): TSESLint.ReportSuggestionArray<MessageIds> => {
  const dateStart = comment.range[0] + 2 + expiredDeadline.index;
  const dateEnd = dateStart + expiredDeadline.raw.length;

  return [
    {
      messageId: 'extendDeadline',
      fix: (fixer) => fixer.replaceTextRange([dateStart, dateEnd], 'YYYY-MM-DD')
    },
    {
      messageId: 'removeExpiredTodo',
      fix: (fixer) => fixer.removeRange(getCommentRemovalRange(sourceCode, [comment]))
    }
  ];
};

const inspectTodoComment = (
  comment: TSESTree.Comment,
  sourceCode: TSESLint.SourceCode,
  config: CompiledTodoConfig,
  todayUtcMs: number,
  context: TSESLint.RuleContext<MessageIds, Options>
): void => {
  const text = comment.value;
  if (config.ignoreRegexes.some((pattern) => pattern.test(text))) {
    return;
  }

  const termMatch = matchTodoTerm(text, config.termsMatcher, config.location);
  if (!termMatch) {
    return;
  }

  const hasReference =
    URL_PATTERN.test(text) ||
    ISSUE_PATTERN.test(text) ||
    TICKET_PATTERN.test(text) ||
    OWNER_PATTERN.test(text) ||
    config.customRefRegexes.some((pattern) => pattern.test(text));
  const deadlines = extractDeadlineDates(text, termMatch);
  const effectiveDeadline = selectEffectiveDeadline(deadlines);
  const hasDate = effectiveDeadline !== null;

  const missingInEither = config.mode === 'either' && !hasReference && !hasDate;
  const needsReference =
    missingInEither || ((config.mode === 'reference' || config.mode === 'both') && !hasReference);
  const needsDate = (config.mode === 'date' || config.mode === 'both') && !hasDate;

  if (config.mode !== 'none' && (needsReference || needsDate)) {
    context.report({
      loc: comment.loc,
      messageId: 'orphanTodo',
      data: ORPHAN_MESSAGE_DATA[config.mode],
      suggest: buildTodoSuggestions(comment, termMatch, missingInEither, needsReference, needsDate)
    });
  }

  if (
    effectiveDeadline !== null &&
    config.checkExpired &&
    effectiveDeadline.date.getTime() < todayUtcMs
  ) {
    context.report({
      loc: comment.loc,
      messageId: 'expiredTodo',
      data: { date: effectiveDeadline.raw },
      suggest: buildExpiredSuggestions(sourceCode, comment, effectiveDeadline)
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
          },
          location: { type: 'string', enum: ['start', 'anywhere'] },
          ignore: {
            type: 'array',
            items: { type: 'string', minLength: 1 }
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
      addDatePlaceholder: 'Insert a deadline placeholder (YYYY-MM-DD) after the TODO keyword.',
      addReferenceAndDatePlaceholder:
        'Insert deadline and issue reference placeholders after the TODO keyword.',
      extendDeadline: 'Replace the expired deadline with a new YYYY-MM-DD placeholder.',
      removeExpiredTodo: 'Remove this expired TODO comment.'
    }
  },
  defaultOptions: [defaultOptions],
  create(context) {
    const rawOption = context.options[0];
    const options = { ...defaultOptions, ...(rawOption ?? {}) };
    const sourceCode = resolveSourceCode(context);
    const config: CompiledTodoConfig = {
      termsMatcher: compileTermsMatcher(options.terms),
      customRefRegexes: compileRegexList(options.referencePatterns, 'referencePatterns'),
      ignoreRegexes: compileRegexList(options.ignore, 'ignore'),
      location: options.location,
      mode: resolveRequirementMode(rawOption),
      checkExpired: options.checkExpired
    };

    return {
      Program() {
        const now = new Date();
        const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

        for (const comment of sourceCode.getAllComments()) {
          inspectTodoComment(comment, sourceCode, config, todayUtcMs, context);
        }
      }
    };
  }
};

/** ESLint rule requiring deferred task markers to carry a tracking link. */
export default rule;
