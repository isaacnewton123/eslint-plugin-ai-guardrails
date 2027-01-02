# ai-guardrails/no-orphan-todos

> **Type**: `problem` · **Default**: `error` · **Fixable**: No · **Suggestions**: Yes

Requires `TODO`, `FIXME`, and `HACK` comments to include a tracking reference (URL or issue number) and/or a deadline.

## Why This Rule Matters

AI coding tools frequently insert vague TODO comments like `// TODO: implement this later` with no tracking information. These orphan TODOs accumulate silently — they never get triaged, prioritized, or cleaned up. Over time they become invisible tech debt.

This rule enforces that every TODO-style comment is actionable: linked to an issue tracker or given an expiration date.

## What It Checks

Scans **all comments** (line and block) for the configured keywords (default: `TODO`, `FIXME`, `HACK`). By default (`location: "start"`), keywords match at the start of a comment line after leading whitespace and decorative block prefixes (`*`), while lowercase markers also require trailing punctuation (`:` or `(`) so normal prose like `// Explain how TODO items are tracked` or `// This is a temporary hack for Safari` is not flagged. Set `location: "anywhere"` to match uppercase terms anywhere inside a comment.

By default (when both `requireReference` and `requireDate` are omitted), a TODO comment is valid if it includes **either** a tracking reference **or** a valid structured `YYYY-MM-DD` deadline:

- **Reference**: a URL (`https://...`), issue number (`#123`), Jira/Linear ticket key (`PROJ-123`, `ENG-42`), owner tag (`(@alice)`), or a custom `referencePatterns` match
- **Date**: a valid `YYYY-MM-DD` deadline in structured TODO syntax — parenthesized header metadata (e.g., `TODO(YYYY-MM-DD)` or `TODO(#123, YYYY-MM-DD)`), a date immediately after the keyword (`TODO YYYY-MM-DD:`), or an explicit deadline label (`due:`, `by`, `before`, `until`, `expires`, `deadline`). URLs and bare historical prose dates are ignored so they neither trigger false `expiredTodo` errors nor satisfy `requireDate`
- **Expiration** (when `checkExpired: true`): inspects all structured `YYYY-MM-DD` deadlines in the comment (preferring explicit header deadlines over labeled dates, or the latest valid deadline) and flags any deadline strictly before today's UTC date with an `expiredTodo` error (today's date is treated as valid)

## Editor Suggestions

For `orphanTodo` violations, this rule provides context-aware ESLint editor suggestions to insert deterministic placeholders (` (#ISSUE)`, `(YYYY-MM-DD)`, or `(YYYY-MM-DD) (#ISSUE)`) after the TODO keyword and any existing parenthesized metadata in both line and block comments. In default mode, both reference and deadline suggestions are offered. For `expiredTodo` violations, editor suggestions offer replacing the expired date with `YYYY-MM-DD` (`extendDeadline`) or removing the comment cleanly (`removeExpiredTodo`). `eslint --fix` never modifies files automatically.

## Options

| Option              | Type                    | Default                     | Description                                                                                                |
| ------------------- | ----------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `requireReference`  | `boolean`               | omitted (`true` or date)    | Explicitly require a URL, `#123` issue, Jira/Linear ticket key (`PROJ-123`), `(@owner)`, or custom pattern |
| `requireDate`       | `boolean`               | omitted (ref or `true`)     | Explicitly require a structured `YYYY-MM-DD` deadline                                                      |
| `dateFormat`        | `string`                | `"YYYY-MM-DD"`              | Expected date format                                                                                       |
| `checkExpired`      | `boolean`               | `true`                      | Report TODO comments whose structured `YYYY-MM-DD` deadline is before today (UTC)                          |
| `referencePatterns` | `string[]`              | `[]`                        | Additional regex strings accepted as tracking references                                                   |
| `terms`             | `string[]`              | `["TODO", "FIXME", "HACK"]` | Keywords to enforce (uppercase markers per `location`, or lowercase leading tags with `:` or `(`)          |
| `location`          | `"start" \| "anywhere"` | `"start"`                   | Where uppercase `terms` match: `"start"` of a comment line (default) or `"anywhere"` in the comment        |
| `ignore`            | `string[]`              | `[]`                        | Regex strings for comments to skip even if they contain a matching TODO keyword                            |

```json
{
  "rules": {
    "ai-guardrails/no-orphan-todos": [
      "error",
      {
        "requireReference": true,
        "requireDate": false,
        "checkExpired": true,
        "referencePatterns": ["\\bRFC[0-9]+\\b"],
        "terms": ["TODO", "FIXME", "HACK"],
        "location": "start",
        "ignore": ["^\\s*TODO\\(generated\\)"]
      }
    ]
  }
}
```

## Examples

### ✅ Valid

With default options (`requireReference` and `requireDate` omitted, `checkExpired: true`), every TODO-style comment must include **either** a tracking reference (URL, `#123` issue number, Jira/Linear ticket key such as `ENG-412`, owner tag `(@alice)`, or custom `referencePatterns` match) **or** a valid `YYYY-MM-DD` deadline. Any `YYYY-MM-DD` date that is present must not be in the past:

```ts
// TODO: https://github.com/user/repo/issues/42
const temp = useWorkaround();

// FIXME #199: handle null cache state after cold start
const cache = getOrCreateCache();

// HACK(ENG-412): temporary workaround for upstream bug
const result = legacyApiCall();

// HACK(2099-08-01): temporary workaround for upstream bug
const legacy = legacyFallback();

// TODO(2099-01-15) #42: migrate to v2 API before deadline
await sendRequest();
```

### ❌ Invalid

```ts
// TODO implement this later
const placeholder = null;

// FIXME: clean this up someday
const messy = buildOutput();

// HACK quick workaround
const patched = applyPatch();

// todo: fix later (leading lowercase tag with ':', still caught)
return fallback();
```

## Recommended Policy

### For most teams (default)

Accept either a tracking reference or a deadline date:

```json
["error"]
```

### Require an issue reference on every TODO

```json
["error", { "requireReference": true }]
```

### For strict teams

Require both a reference and a deadline:

```json
["error", { "requireReference": true, "requireDate": true }]
```

### For adoption phase

Start with just warnings to surface orphan TODOs without blocking:

```json
["warn", { "requireReference": true }]
```

## When Not To Use This Rule

- Codebases that don't use an issue tracker (though you should consider starting)
- Rapid prototyping phases where you intentionally want quick TODOs (disable temporarily)
