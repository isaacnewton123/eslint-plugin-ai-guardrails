# Configuration Guide

This guide covers all configuration options for `eslint-plugin-ai-guardrails`.

---

## Supported File Types

AI Guardrails only applies to TypeScript files:

- `*.ts`, `*.tsx`, `*.mts`, `*.cts`

JavaScript files are intentionally excluded — this plugin targets TypeScript-first workflows where AI tools generate the most structural debt.

---

## One-Command Setup

The fastest way to configure everything:

```bash
npx eslint-plugin-ai-guardrails init
# or using the short alias:
npx ai-guardrails init
# day-2 AI rule syncing without touching scripts or deps:
npx ai-guardrails sync --preset strict
```

By default, `init` runs in **non-destructive safe mode**:

- Detects your framework (**Vite**, **Next.js**, **Elysia** via the `elysia` dependency, or **Generic**), package manager (`npm`, `pnpm`, `yarn`, or `bun`), module format, and existing ESLint flat config across all six official filenames (`eslint.config.js`, `eslint.config.mjs`, `eslint.config.cjs`, `eslint.config.ts`, `eslint.config.mts`, `eslint.config.cts`)
- Displays the detected framework, resolved config format, and exact files affected before prompting
- Safely **AST-merges** `eslint-plugin-ai-guardrails` into supported existing flat configs (creating a `.bak` backup and preserving user rules and comments), or prints format-matched copy-paste integration snippets when dynamic syntax cannot be safely merged; preserves existing `vite.config.ts`, `tsconfig*.json`, legacy `.eslintrc*`, and custom AI rule files
- Adds only missing `package.json` scripts (using your detected package manager and `--max-warnings 0` for `lint`), preserving all existing script keys
- Installs missing devDependencies, auto-detects active AI assistants (`AGENTS.md`, `CLAUDE.md`/`.claude/`, `.github/copilot-instructions.md`/`.github/instructions/`, `.cursor/`, `.windsurf/`, `.kiro/`), and generates or safely merges preset-synced AI guardrail instructions using managed markers (defaulting to root `AGENTS.md` when no markers are found)

Use `npx ai-guardrails sync` to update managed AI assistant rule files (e.g., when switching `--preset`) without modifying `package.json` scripts or installing dependencies.

### CLI Options

| Flag                    | Description                                                                                                                  |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `-y`, `--yes`           | Skip interactive confirmation prompt (for CI/non-interactive shells)                                                         |
| `--dry-run`             | Preview planned changes without modifying files or installing packages                                                       |
| `--force`               | Back up existing target files to `.bak` and overwrite them (also backs up and removes legacy `.eslintrc*`)                   |
| `--framework <name>`    | Override detected framework (`vite`, `nextjs`, `elysia`, or `generic`)                                                       |
| `--config-format <fmt>` | Target ESLint config format (`auto`, `esm`, `cjs`, `ts`, `js`, `mjs`, `mts`, or `cts`; adds `jiti` on Node <24.3)            |
| `--ai-tools <list>`     | Target specific AI tools (`agents`, `claude`, `copilot`, `cursor`, `windsurf`, `kiro`, or `all`; auto-detected when omitted) |
| `--preset <name>`       | ESLint and AI guardrails preset (`relaxed`, `recommended`, or `strict`; default: `recommended`)                              |
| `--skip-ai-rules`       | Skip detecting and generating AI assistant rule files                                                                        |
| `--skip-install`        | Skip installing missing devDependencies                                                                                      |
| `-v`, `--version`       | Show package version                                                                                                         |
| `-h`, `--help`          | Show CLI usage and flag help                                                                                                 |

---

## ESLint v9 / v10 — Flat Config

### Minimal

```js
// eslint.config.mjs
import aiGuardrails from 'eslint-plugin-ai-guardrails';

export default [aiGuardrails.flatConfigs.recommended];
```

### With `@eslint/js` + `typescript-eslint`

```js
// eslint.config.mjs
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import aiGuardrails from 'eslint-plugin-ai-guardrails';

export default [
  { ignores: ['dist', 'build', 'coverage', 'node_modules'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  aiGuardrails.flatConfigs.recommended
];
```

### CJS (CommonJS)

```js
// eslint.config.cjs
const aiGuardrails = require('eslint-plugin-ai-guardrails');

module.exports = [aiGuardrails.flatConfigs.recommended];
```

---

## ESLint v8 — Legacy Config

### Using `extends`

```json
// .eslintrc.json
{
  "parser": "@typescript-eslint/parser",
  "plugins": ["ai-guardrails"],
  "extends": ["plugin:ai-guardrails/recommended"]
}
```

### Manual rule configuration

```json
{
  "parser": "@typescript-eslint/parser",
  "plugins": ["ai-guardrails"],
  "rules": {
    "ai-guardrails/max-file-lines": "warn",
    "ai-guardrails/max-function-lines": "warn",
    "ai-guardrails/no-orphan-todos": "error",
    "ai-guardrails/no-ai-obvious-comments": "warn"
  }
}
```

---

## Rule Options Reference

### `max-file-lines`

```json
["warn", { "max": 300, "skipBlankLines": true, "skipComments": false }]
```

| Option           | Type      | Default | Description                      |
| ---------------- | --------- | ------- | -------------------------------- |
| `max`            | `number`  | `300`   | Maximum effective lines per file |
| `skipBlankLines` | `boolean` | `true`  | Don't count blank lines          |
| `skipComments`   | `boolean` | `false` | Don't count comment lines        |

### `max-function-lines`

```json
[
  "warn",
  {
    "max": 50,
    "skipBlankLines": true,
    "skipComments": true,
    "skipSingleLine": false,
    "ignoreCallbacks": ["describe", "suite", "context"]
  }
]
```

| Option            | Type       | Default                            | Description                                                                                    |
| ----------------- | ---------- | ---------------------------------- | ---------------------------------------------------------------------------------------------- |
| `max`             | `number`   | `50`                               | Maximum effective lines per function body                                                      |
| `skipBlankLines`  | `boolean`  | `true`                             | Don't count blank lines                                                                        |
| `skipComments`    | `boolean`  | `true`                             | Don't count comment lines                                                                      |
| `skipSingleLine`  | `boolean`  | `false`                            | Ignore single-line functions                                                                   |
| `ignoreCallbacks` | `string[]` | `["describe", "suite", "context"]` | Callback callee names to exempt (including `.only`, `.skip`, and `.each(...)` member variants) |

### `no-orphan-todos`

By default (when both `requireReference` and `requireDate` are omitted), a TODO comment is valid if it includes **either** a tracking reference (URL, `#123`, Jira/Linear ticket key like `PROJ-123`, owner tag `(@owner)`, or custom `referencePatterns` match) **or** a valid structured `YYYY-MM-DD` deadline. By default (`location: "start"`), keywords match at the start of a comment line, while lowercase keywords require leading-tag punctuation (`:` or `(` such as `// todo:` or `// hack(...)`).

```json
[
  "error",
  {
    "dateFormat": "YYYY-MM-DD",
    "checkExpired": true,
    "referencePatterns": [],
    "terms": ["TODO", "FIXME", "HACK"],
    "location": "start",
    "ignore": []
  }
]
```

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

### `no-ai-obvious-comments`

```json
[
  "warn",
  {
    "maxLineLength": 80,
    "maxDensity": 20,
    "maxSmallFileDensity": 30,
    "smallFileLineThreshold": 50,
    "maxDocstringLines": 10,
    "maxInlineLines": 3,
    "ignoreUrls": true,
    "checkDensity": true,
    "checkLineLength": true,
    "checkVerticalLimits": true,
    "checkCommentedOutCode": true,
    "checkObviousComments": true
  }
]
```

| Option                   | Type      | Default     | Description                                                                                    |
| ------------------------ | --------- | ----------- | ---------------------------------------------------------------------------------------------- |
| `maxLineLength`          | `number`  | `80`        | Maximum characters per comment line                                                            |
| `maxDensity`             | `number`  | `20`        | Maximum comment line percentage for normal files                                               |
| `maxSmallFileDensity`    | `number`  | `30`        | Maximum comment line percentage for small files                                                |
| `smallFileLineThreshold` | `number`  | `50`        | Line count below which `maxSmallFileDensity` applies                                           |
| `maxDocstringLines`      | `number`  | `10`        | Maximum consecutive lines for function docstrings                                              |
| `maxInlineLines`         | `number`  | `3`         | Maximum consecutive lines for inline comment blocks                                            |
| `ignoreUrls`             | `boolean` | `true`      | Skip `maxLineLength` checks on comment lines containing URLs                                   |
| `ignorePattern`          | `string`  | `undefined` | Optional regex string to skip horizontal width, commented-out code, and obvious-comment checks |
| `checkDensity`           | `boolean` | `true`      | Enable/disable comment density check                                                           |
| `checkLineLength`        | `boolean` | `true`      | Enable/disable horizontal line length check                                                    |
| `checkVerticalLimits`    | `boolean` | `true`      | Enable/disable vertical consecutive comment block limits                                       |
| `checkCommentedOutCode`  | `boolean` | `true`      | Enable/disable commented-out code detection                                                    |
| `checkObviousComments`   | `boolean` | `true`      | Enable/disable obvious comment detection                                                       |

---

## Built-In Team Presets

AI Guardrails ships three built-in presets (`relaxed`, `recommended`, and `strict`) for both ESLint v9 / v10 flat configs and ESLint v8 legacy configs.

### Relaxed (getting started)

Sets `max-file-lines` to `500` (`warn`), `max-function-lines` to `80` (`warn`), `no-orphan-todos` to `warn`, and `no-ai-obvious-comments` to `warn`.

```js
// ESLint v9 / v10 (eslint.config.mjs)
import aiGuardrails from 'eslint-plugin-ai-guardrails';

export default [aiGuardrails.flatConfigs.relaxed];
```

```json
// ESLint v8 (.eslintrc.json)
{
  "extends": ["plugin:ai-guardrails/relaxed"]
}
```

### Recommended (default)

Balanced defaults (`max-file-lines`: `warn`, `max-function-lines`: `warn`, `no-orphan-todos`: `error`, `no-ai-obvious-comments`: `warn`).

```js
// ESLint v9 / v10 (eslint.config.mjs)
import aiGuardrails from 'eslint-plugin-ai-guardrails';

export default [aiGuardrails.flatConfigs.recommended];
```

```json
// ESLint v8 (.eslintrc.json)
{
  "extends": ["plugin:ai-guardrails/recommended"]
}
```

### Strict (established teams)

Sets `max-file-lines` to `200` (`error`), `max-function-lines` to `30` (`error`), `no-orphan-todos` to `error` with `{ requireReference: true, requireDate: true }`, and `no-ai-obvious-comments` to `error`.

```js
// ESLint v9 / v10 (eslint.config.mjs)
import aiGuardrails from 'eslint-plugin-ai-guardrails';

export default [aiGuardrails.flatConfigs.strict];
```

```json
// ESLint v8 (.eslintrc.json)
{
  "extends": ["plugin:ai-guardrails/strict"]
}
```

---

## CI: Fail Build on Warnings

Use `--max-warnings 0` to treat warnings as errors in CI:

```json
{
  "scripts": {
    "lint": "eslint . --max-warnings 0",
    "typecheck": "tsc --noEmit",
    "build": "npm run lint && npm run typecheck && <build-step>"
  }
}
```
