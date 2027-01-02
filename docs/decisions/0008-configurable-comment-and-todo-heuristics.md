# ADR-0008: Configurable heuristic design for `no-ai-obvious-comments` and `no-orphan-todos`

## Status

Accepted

## Date

2026-04-12

## Context

Both `no-ai-obvious-comments` and `no-orphan-todos` rely on heuristics rather than full semantic analysis. Early versions used narrow defaults (empty schema in `no-ai-obvious-comments`, limited ticket formats in `no-orphan-todos`) that caused false positives on long URLs, Jira/Linear ticket keys, or domain-specific comment conventions, while teams also wanted opt-in quick-fixes without risking destructive `eslint --fix` deletions.

Relevant modules:

- `src/rules/no-ai-obvious-comments.ts`
- `src/rules/utils/obvious-comments-options.ts` (`DEFAULT_OBVIOUS_COMMENTS_OPTIONS`, `OBVIOUS_COMMENTS_SCHEMA`)
- `src/rules/utils/comment-ast.ts`, `src/rules/utils/comment-blocks.ts`, `src/rules/utils/comment-fix.ts`, `src/rules/utils/comment-heuristics.ts`, `src/rules/utils/report-loc.ts`
- `src/rules/no-orphan-todos.ts`

## Considered Options

### Option 1: Configurable heuristics with sensible defaults, top-level `program.body` AST scope, and opt-in editor suggestions

- **Pros**: Zero-config defaults work out of the box (`recommended` runs `no-ai-obvious-comments` at `warn` and `no-orphan-todos` at `error`), while teams can tune thresholds (`maxLineLength`, `maxDensity`, `maxSmallFileDensity`, `smallFileLineThreshold`, `maxDocstringLines`, `maxInlineLines`), toggle individual checks (`checkDensity`, `checkLineLength`, `checkVerticalLimits`, `checkCommentedOutCode`, `checkObviousComments`), exempt URLs/patterns (`ignoreUrls`, `ignorePattern`), recognize built-in Jira/Linear ticket keys (`ENG-412`) and custom `referencePatterns`, enforce `checkExpired` deadlines, and customize `terms`. Editor suggestions (`hasSuggestions: true`) let developers accept fixes per-violation without destructive `--fix`.
- **Cons**: Larger option schemas to document and maintain; top-level `program.body` scoping for obvious-comment matching in `no-ai-obvious-comments` intentionally does not run inside nested function bodies.

### Option 2: Hardcoded zero-option heuristics

- **Pros**: Minimal schema and configuration surface.
- **Cons**: Forces teams to disable an entire rule when a single sub-check (such as density or 80-char width on long links) conflicts with their codebase conventions.
- **Rejected**: Caused unnecessary friction and rule opt-outs in real repositories.

### Option 3: Destructive `meta.fixable` autofixes

- **Pros**: `eslint --fix` could strip flagged comments automatically.
- **Cons**: Heuristic false positives would silently delete human-written explanations or insert placeholder TODO text into committed code during automated fix passes.
- **Rejected**: Comment removal and TODO placeholder insertion require human confirmation, making ESLint `hasSuggestions: true` the safer primitive.

## Decision

Design `no-ai-obvious-comments` and `no-orphan-todos` around configurable, opt-in-tunable heuristics with safe editor suggestions:

- **`no-ai-obvious-comments`**: Expose full threshold and per-check toggle options in `OBVIOUS_COMMENTS_SCHEMA` (`src/rules/utils/obvious-comments-options.ts`), use word-boundary/code-syntax heuristics for commented-out code while ignoring `eslint-*`/`@ts-*` directives, skip URL lines (`ignoreUrls: true`) and tracked TODO lines on horizontal width checks, classify JSDoc blocks, top-level declarations, and class methods as docstrings, scope obvious-comment statement matching to top-level `program.body` statements for predictable performance and low noise, and provide opt-in removal suggestions only for `commentedOutCode` and `obviousComment`.
- **`no-orphan-todos`**: Accept either a tracking reference (URLs, `#123`, built-in Jira/Linear ticket keys `\b[A-Z][A-Z0-9]+-[0-9]+\b`, `(@owner)`, or custom `referencePatterns`) or a valid `YYYY-MM-DD` deadline by default when both `requireReference` and `requireDate` are omitted, support explicit boolean overrides, flag past UTC deadlines by default (`checkExpired: true`), allow custom `terms` (uppercase anywhere or lowercase leading tags with `:`/`(`), and provide context-aware placeholder suggestions for `orphanTodo`.

## Consequences

- **Positive**: Teams can adopt both rules incrementally without disabling them wholesale when one heuristic clashes with local style.
- **Positive**: `eslint --fix` never silently deletes comments or injects placeholder text.
- **Trade-off**: Top-level `program.body` scoping in `no-ai-obvious-comments` means obvious comments inside nested function bodies are not flagged (documented explicitly in `docs/rules/no-ai-obvious-comments.md`).
