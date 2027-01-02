# ADR-0003: Lazy `@typescript-eslint/parser` resolution

## Status

Accepted

## Date

2026-04-12

## Context

In ESLint v9 flat config, a self-contained preset (`flatConfigs.recommended`) needs `languageOptions.parser` set to `@typescript-eslint/parser` so TypeScript syntax parses out of the box. However, `@typescript-eslint/parser` is declared as an optional peer dependency in `package.json` (`peerDependenciesMeta["@typescript-eslint/parser"].optional: true`), because users may run `npx eslint-plugin-ai-guardrails init` or import plugin metadata/rules before `@typescript-eslint/parser` is installed, or may supply their own parser via `typescript-eslint`.

Relevant modules:

- `src/index.ts` (`loadParser`, `buildFlatConfigs`)
- `package.json` (`peerDependencies`, `peerDependenciesMeta`)

## Considered Options

### Option 1: Lazy, cached resolution inside `flatConfigs` getters

- **Pros**: Importing `eslint-plugin-ai-guardrails` never crashes if `@typescript-eslint/parser` is absent; parser resolution happens at most once on first access to a `flatConfigs` preset; missing parser degrades gracefully to `undefined`.
- **Cons**: Slight indirection via JavaScript getters (`get relaxed()`, `get recommended()`, `get strict()`) instead of plain static objects.

### Option 2: Top-level static `import` / `require('@typescript-eslint/parser')`

- **Pros**: Simpler module initialization.
- **Cons**: Throws `MODULE_NOT_FOUND` on import whenever `@typescript-eslint/parser` is not yet installed, breaking `init` and lightweight introspection.
- **Rejected**: Makes the optional peer dependency effectively mandatory at import time.

### Option 3: Omit `languageOptions.parser` from `flatConfigs` completely

- **Pros**: Eliminates parser loading logic altogether.
- **Cons**: Standalone `export default [aiGuardrails.flatConfigs.recommended]` fails to parse TypeScript syntax unless the user manually wires up `@typescript-eslint/parser`.
- **Rejected**: Degrades the zero-config flat-config setup experience documented in `README.md`.

## Decision

Resolve `@typescript-eslint/parser` lazily inside `loadParser()` in `src/index.ts`, wrapped in a `try`/`catch` that returns `undefined` if unavailable, and cache both the resolved parser and each constructed preset inside `buildFlatConfigs()` getter accessors.

## Consequences

- **Positive**: Importing the plugin or running the CLI never crashes when `@typescript-eslint/parser` is missing.
- **Positive**: Standalone flat-config usage automatically parses TypeScript when `@typescript-eslint/parser` is installed.
- **Trade-off**: If a caller accesses `flatConfigs.*` without `@typescript-eslint/parser` installed, `languageOptions.parser` is `undefined` and the caller must provide a TypeScript parser in their ESLint config.
