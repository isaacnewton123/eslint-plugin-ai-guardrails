# ADR-0002: Dual ESLint v8 (legacy) and v9 (flat config) support

## Status

Superseded by ADR-0009

## Date

2026-04-12

## Context

Ecosystem adoption of ESLint v9 flat config (`eslint.config.*`) is underway, while many production TypeScript repositories (especially Express and legacy monorepos) still run ESLint v8 with `.eslintrc.*`. At the same time, ESLint v9 removed `context.getSourceCode()` in favor of `context.sourceCode`, and flat configs require plugin self-references and `languageOptions.parser` instead of string-based `plugins` and `parser` fields.

Relevant modules:

- `package.json` (`peerDependencies.eslint: "^8.0.0 || ^9.0.0"`)
- `src/index.ts` (`configs` and `flatConfigs`)
- `src/configs/presets.ts` (`createLegacyConfig`, `cloneRules`)
- `src/configs/recommended.ts`
- `src/rules/utils/source-code.ts` (`resolveSourceCode`)
- `scripts/smoke-test.mjs`

## Considered Options

### Option 1: Export both legacy `configs` and flat `flatConfigs` with a shared compatibility shim

- **Pros**: Supports both ESLint v8 and v9 users from a single package release; teams can migrate from `.eslintrc` to `eslint.config.mjs` without replacing the plugin.
- **Cons**: Requires maintaining both config shapes, cloning rule entries to prevent shared mutable state, and testing both ESLint versions in smoke tests.

### Option 2: Support ESLint v9 flat config only

- **Pros**: Smaller export surface and no legacy `overrides` builder.
- **Cons**: Excludes ESLint v8 codebases that have not migrated yet.
- **Rejected**: Unnecessarily blocks adoption in existing TypeScript codebases.

### Option 3: Publish separate major versions for ESLint v8 and v9

- **Pros**: Clean separation per major line.
- **Cons**: Doubles maintenance burden for bug fixes and rule enhancements.
- **Rejected**: Compatibility overhead between v8 and v9 is small enough to encapsulate cleanly in `src/rules/utils/source-code.ts` and `src/configs/presets.ts`.

## Decision

Support both ESLint v8 (`^8.0.0`) and ESLint v9 (`^9.0.0`) in a single release:

- Export legacy `.eslintrc` presets under `plugin.configs.{relaxed,recommended,strict}` via `createLegacyConfig()` in `src/configs/presets.ts`.
- Export flat config presets under `plugin.flatConfigs.{relaxed,recommended,strict}` via `buildFlatConfigs()` in `src/index.ts`.
- Route all rule source-code access through `resolveSourceCode(context)` in `src/rules/utils/source-code.ts`, supporting both `context.sourceCode` and `context.getSourceCode()`.
- Verify both ESLint v8 and v9 consumption in `scripts/smoke-test.mjs` and `tests/integration.test.ts`.

## Consequences

- **Positive**: Users on ESLint v8 and v9 get identical rules, globs, and preset severities (`relaxed`, `recommended`, `strict`).
- **Positive**: `cloneRules()` guarantees mutating a legacy config object cannot leak into a flat config object or vice versa.
- **Trade-off**: Contributors must continue using `resolveSourceCode(context)` in all rules and keep `peerDependencies.eslint` compatible with both v8 and v9 until ESLint v8 is formally deprecated in a major release.
