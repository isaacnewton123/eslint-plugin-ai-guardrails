# ADR-0001: TypeScript-only file globs in config presets

## Status

Accepted

## Date

2026-04-12

## Context

`eslint-plugin-ai-guardrails` ships three presets (`relaxed`, `recommended`, and `strict`) for both ESLint v9 flat config and ESLint v8 legacy config. Applying these presets unconditionally to every file in a repository causes unexpected failures on plain JavaScript build scripts (such as `eslint.config.mjs`, `postcss.config.js`, or generated `.cjs` bundles) and forces `@typescript-eslint/parser` onto non-TypeScript files where it may conflict with other language parsers.

Relevant modules:

- `src/configs/presets.ts` (`TYPESCRIPT_FILE_GLOBS`, `createLegacyConfig`)
- `src/configs/recommended.ts`
- `src/index.ts` (`buildFlatConfig`)

## Considered Options

### Option 1: Restrict presets to TypeScript file globs (`**/*.{ts,tsx,mts,cts}`)

- **Pros**: Matches the plugin's TypeScript-first audience, avoids surprising lint errors on JS tooling configs, and keeps flat-config `files` and legacy `overrides[0].files` identical.
- **Cons**: Projects that want rules enforced on `.js` or `.jsx` files must add an explicit custom config entry overriding `files`.

### Option 2: Apply presets to all JavaScript and TypeScript files (`**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}`)

- **Pros**: Covers mixed JS/TS repositories out of the box.
- **Cons**: Causes parser conflicts and noisy warnings in JS config files, build scripts, and vendored assets.
- **Rejected**: Creates setup friction in real-world TypeScript repositories where root `.js`/`.mjs` files are build tooling rather than application code.

### Option 3: Omit `files` from flat config presets (match all files)

- **Pros**: Simplest preset object.
- **Cons**: Applies `@typescript-eslint/parser` globally across JSON, Markdown, or JS files if other plugins are present in the flat config array.
- **Rejected**: Violates flat-config scoping best practices and breaks multi-language ESLint setups.

## Decision

Scope all built-in presets (`relaxed`, `recommended`, `strict`) in both `flatConfigs` and legacy `configs` to `TYPESCRIPT_FILE_GLOBS = ['**/*.{ts,tsx,mts,cts}']` defined in `src/configs/presets.ts`.

## Consequences

- **Positive**: Dropping `aiGuardrails.flatConfigs.recommended` into an existing ESLint v9 config only lints TypeScript source files and does not interfere with JS config files or non-TS plugins.
- **Positive**: Legacy `configs.<preset>.overrides[0].files` and `flatConfigs.<preset>.files` stay in strict parity, verified by `tests/integration.test.ts`.
- **Trade-off**: Users who want to lint `.js` or `.jsx` files must add a custom ESLint config object specifying their desired `files` glob.
