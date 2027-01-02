# ai-guardrails/no-ai-obvious-comments

> **Type**: `problem` · **Default**: `warn` · **Fixable**: No · **Suggestions**: Yes

A comprehensive, multi-faceted comment linter that strictly enforces professional comment standards regarding density, vertical/horizontal limits, and content quality.

## Why This Rule Matters

Instead of outright banning comments, this rule enforces a high bar for comment quality. AI assistants are prone to generating excessive, overly verbose, or obvious comments that restate what the code already says. This rule ensures comments are concise, necessary, and explain _why_ rather than _what_.

## How Detection Works

This rule evaluates comments in the file against four configurable criteria. All violations report at the configured rule severity (`warn` in the `recommended` preset, `error` in `strict`):

### 1. Density Control (Comment-to-Code Ratio)

To prevent files from becoming overwhelmed with comments, the rule enforces a configurable density limit (`checkDensity`, enabled by default):

- **Maximum 20%** (`maxDensity`) comment lines for files with `>= 50` lines (`smallFileLineThreshold`).
- **Maximum 30%** (`maxSmallFileDensity`) comment lines for smaller files (`< 50` lines).

### 2. Horizontal Limit

Every comment line must be **80 characters or fewer** (`maxLineLength`, including indentation and markers like `//`) when `checkLineLength` is enabled. By default, comment lines containing HTTP(S) URLs are skipped (`ignoreUrls: true`), and you can exempt additional lines via `ignorePattern`.

### 3. Vertical Limit (Consecutive Lines)

When `checkVerticalLimits` is enabled, comments are grouped into consecutive blocks. The limit depends on whether the block sits at the top level of the module (`program.body`):

- **Docstrings** (top-level `program.body` comment blocks immediately preceding a function declaration/expression, including exported declarations): **Maximum 10 lines** (`maxDocstringLines`).
- **Inline Logic** (all other comments, including comments inside function bodies or blocks): **Maximum 3 lines** (`maxInlineLines`).
  If a comment block exceeds these limits, it should be moved to external documentation or linked.

### 4. Content Quality

- **Commented-Out Code** (`checkCommentedOutCode`): Scans all comments for leftover code (using heuristics such as `const`, `let`, `var`, `function`, `class`, `interface`, `type`, `import`, `export`, `=>`, `===`, `!==`) while skipping `eslint-*` and `@ts-*` directive comments, reporting at the configured rule severity and urging the use of Version Control instead.
- **Obvious Comments** (`checkObviousComments`): Inspects top-level `program.body` comment blocks that immediately precede the next top-level statement (`nextStatement.loc.start.line === block.endLine + 1`). Reports at the configured rule severity if the comment simply repeats the code's function (e.g., `// increment counter` over `counter += 1`, or short/trigger-word comments whose words overlap with tokens in the following statement). Comments inside nested blocks or function bodies are not checked by obvious-comment matching.

## Examples

### ❌ Invalid

```ts
// 1. Density Limit Violation
// A file with 5 lines of code and 10 lines of comments
// will fail the 30% density threshold.
const x = 1;

// 2. Horizontal Limit Violation
// This comment line is completely excessive and exceeds the 80 character limit that we have strictly set to ensure vertical readability.

// 3. Vertical Limit Violation (Inline)
// We need to loop over the array
// and then we will filter out the bad values
// because the API sometimes returns null
// and we don't want our app to crash.
const validData = data.filter(Boolean);

// 4. Commented-out code
// const oldData = fetchOldAPI();
const data = fetchNewAPI();

// 5. Obvious comment
// increment counter
counter += 1;
```

### ✅ Valid

```ts
// Process user data carefully due to DST edge cases
function processUser(user) {
  // We filter nulls because the legacy API can return sparse arrays
  const validData = user.data.filter(Boolean);

  return validData;
}
```

## Editor Suggestions

This rule provides safe, opt-in ESLint editor suggestions (quick-fixes) for `commentedOutCode` and `obviousComment` violations so you can remove flagged comments in one click without running destructive autofixes during `eslint --fix`. Density, horizontal, and vertical limit violations do not offer removal suggestions to avoid discarding valuable context.

## Options

All options are optional and preserve the defaults below when omitted:

| Option                   | Type      | Default     | Description                                                                 |
| ------------------------ | --------- | ----------- | --------------------------------------------------------------------------- |
| `maxLineLength`          | `number`  | `80`        | Maximum characters per comment line                                         |
| `maxDensity`             | `number`  | `20`        | Maximum comment percentage for files with `>= smallFileLineThreshold` lines |
| `maxSmallFileDensity`    | `number`  | `30`        | Maximum comment percentage for files with `< smallFileLineThreshold` lines  |
| `smallFileLineThreshold` | `number`  | `50`        | Line count below which `maxSmallFileDensity` applies                        |
| `maxDocstringLines`      | `number`  | `10`        | Maximum consecutive lines for function docstrings                           |
| `maxInlineLines`         | `number`  | `3`         | Maximum consecutive lines for inline comment blocks                         |
| `ignoreUrls`             | `boolean` | `true`      | Skip horizontal width checks on comment lines containing URLs               |
| `ignorePattern`          | `string`  | `undefined` | Optional regex string to skip horizontal width checks on matching lines     |
| `checkDensity`           | `boolean` | `true`      | Enable or disable comment density checking                                  |
| `checkLineLength`        | `boolean` | `true`      | Enable or disable horizontal line length checking                           |
| `checkVerticalLimits`    | `boolean` | `true`      | Enable or disable consecutive comment block limits                          |
| `checkCommentedOutCode`  | `boolean` | `true`      | Enable or disable commented-out code detection                              |
| `checkObviousComments`   | `boolean` | `true`      | Enable or disable obvious comment detection                                 |

### Example Configuration

```json
{
  "rules": {
    "ai-guardrails/no-ai-obvious-comments": [
      "warn",
      {
        "maxLineLength": 100,
        "ignoreUrls": true,
        "ignorePattern": "@see\\s+",
        "maxDocstringLines": 15,
        "checkDensity": false
      }
    ]
  }
}
```
