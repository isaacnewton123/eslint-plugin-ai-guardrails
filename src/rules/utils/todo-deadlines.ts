/** Controls where uppercase task keywords match inside a comment. */
export type TodoLocation = 'start' | 'anywhere';

/** Compiled matchers for configured task keywords. */
export type CompiledTermsMatcher = {
  anywhereExactRegex: RegExp;
  startExactRegex: RegExp;
  leadingTagRegex: RegExp;
};

/** Structured deadline match extracted from a task comment. */
export type DeadlineMatch = {
  raw: string;
  date: Date;
  index: number;
  source: 'header' | 'label';
};

/** Matched task keyword location within comment text. */
export type TermMatch = {
  index: number;
  length: number;
};

/** Matches HTTP(S) URLs inside comment text. */
export const URL_PATTERN = /https?:\/\/[^\s)]+/iu;

const URL_PATTERN_GLOBAL = /https?:\/\/[^\s)]+/giu;
const DATE_EXACT_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;
const DATE_GLOBAL_PATTERN = /\b\d{4}-\d{2}-\d{2}\b/gu;
const PAREN_HEADER_PATTERN = /^(?:[ \t]*\([^)\r\n]*\))+/u;
const INLINE_HEADER_DATE_PATTERN = /^[ \t]*:?[ \t]*(\d{4}-\d{2}-\d{2})\b/u;
const LABELED_DEADLINE_PATTERN =
  /\b(?:due|by|before|until|expires?|deadline)\s*:?\s*(\d{4}-\d{2}-\d{2})\b/giu;

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/** Compiles regexes for matching configured task keywords. */
export const compileTermsMatcher = (terms: readonly string[]): CompiledTermsMatcher => {
  const escaped = [...terms].sort((a, b) => b.length - a.length).map(escapeRegExp);
  const pattern = escaped.join('|');
  return {
    anywhereExactRegex: new RegExp(`(?<![A-Za-z0-9_])(?:${pattern})(?![A-Za-z0-9_])`, 'u'),
    startExactRegex: new RegExp(`^([ \\t]*(?:\\*+[ \\t]*)?)(${pattern})(?![A-Za-z0-9_])`, 'mu'),
    leadingTagRegex: new RegExp(`^([ \\t]*(?:\\*+[ \\t]*)?)(${pattern})(?=[ \\t]*[:(])`, 'imu')
  };
};

/** Finds the first matching task keyword according to the location mode. */
export const matchTodoTerm = (
  text: string,
  matcher: CompiledTermsMatcher,
  location: TodoLocation
): TermMatch | null => {
  if (location === 'anywhere') {
    const exactMatch = matcher.anywhereExactRegex.exec(text);
    if (exactMatch) {
      return { index: exactMatch.index, length: exactMatch[0].length };
    }
  } else {
    const startMatch = matcher.startExactRegex.exec(text);
    if (startMatch) {
      return { index: startMatch.index + startMatch[1].length, length: startMatch[2].length };
    }
  }

  const tagMatch = matcher.leadingTagRegex.exec(text);
  if (tagMatch) {
    return { index: tagMatch.index + tagMatch[1].length, length: tagMatch[2].length };
  }

  return null;
};

/** Compiles an array of regex strings for a named rule option. */
export const compileRegexList = (patterns: readonly string[], optionName: string): RegExp[] =>
  patterns.map((pattern) => {
    try {
      return new RegExp(pattern, 'u');
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Invalid ${optionName} regex "${pattern}": ${reason}`);
    }
  });

/** Replaces URL characters with spaces while preserving character offsets. */
export const maskUrls = (text: string): string =>
  text.replace(URL_PATTERN_GLOBAL, (match) => ' '.repeat(match.length));

/** Parses a strict YYYY-MM-DD calendar date into a UTC Date instance. */
export const parseUtcDate = (value: string): Date | null => {
  if (!DATE_EXACT_PATTERN.test(value)) {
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
    date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month && date.getUTCDate() === day;

  return matchesCalendar ? date : null;
};

const addMatchesInRange = (
  slice: string,
  baseOffset: number,
  source: 'header' | 'label',
  seenIndices: Set<number>,
  results: DeadlineMatch[]
): void => {
  for (const match of slice.matchAll(DATE_GLOBAL_PATTERN)) {
    const raw = match[0];
    const index = baseOffset + (match.index ?? 0);
    if (seenIndices.has(index)) {
      continue;
    }
    const date = parseUtcDate(raw);
    if (date) {
      seenIndices.add(index);
      results.push({ raw, date, index, source });
    }
  }
};

/** Extracts valid structured deadline dates after masking URLs. */
export const extractDeadlineDates = (text: string, termMatch: TermMatch): DeadlineMatch[] => {
  const masked = maskUrls(text);
  const afterOffset = termMatch.index + termMatch.length;
  const afterTerm = masked.slice(afterOffset);
  const results: DeadlineMatch[] = [];
  const seenIndices = new Set<number>();

  const parenHeader = PAREN_HEADER_PATTERN.exec(afterTerm);
  if (parenHeader) {
    addMatchesInRange(parenHeader[0], afterOffset, 'header', seenIndices, results);
  } else {
    const inlineDate = INLINE_HEADER_DATE_PATTERN.exec(afterTerm);
    if (inlineDate) {
      const raw = inlineDate[1];
      const index = afterOffset + inlineDate[0].lastIndexOf(raw);
      const date = parseUtcDate(raw);
      if (date) {
        seenIndices.add(index);
        results.push({ raw, date, index, source: 'header' });
      }
    }
  }

  for (const match of masked.matchAll(LABELED_DEADLINE_PATTERN)) {
    const raw = match[1];
    const index = (match.index ?? 0) + match[0].lastIndexOf(raw);
    if (seenIndices.has(index)) {
      continue;
    }
    const date = parseUtcDate(raw);
    if (date) {
      seenIndices.add(index);
      results.push({ raw, date, index, source: 'label' });
    }
  }

  return results;
};

/** Picks the latest header deadline if present, else latest label date. */
export const selectEffectiveDeadline = (
  deadlines: readonly DeadlineMatch[]
): DeadlineMatch | null => {
  if (deadlines.length === 0) {
    return null;
  }

  const headerDeadlines = deadlines.filter((entry) => entry.source === 'header');
  const pool = headerDeadlines.length > 0 ? headerDeadlines : deadlines;

  let latest = pool[0];
  for (let i = 1; i < pool.length; i += 1) {
    if (pool[i].date.getTime() > latest.date.getTime()) {
      latest = pool[i];
    }
  }
  return latest;
};
