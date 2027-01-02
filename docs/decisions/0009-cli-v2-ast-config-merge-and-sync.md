# ADR-0009: CLI v2 AST-based ESLint flat config merging, multi-format scaffolding, and `sync`

## Status

Accepted (supersedes CLI runtime dependency and AST-merge restrictions in [ADR-0005](0005-zero-runtime-dependencies.md) and [ADR-0007](0007-non-destructive-cli-init-safe-mode.md))

## Date

2027-01-02

## Context

In brownfield repositories that already have an ESLint flat config (`eslint.config.{js,mjs,cjs,ts,mts,cts}`), skipping the config in safe mode forced manual copy-paste onboarding while still printing a misleading "AI-safe" banner. Additionally, teams needed:

- Safe AST-based merging for existing ESM, CommonJS, and TypeScript flat configs with automatic `.bak` backups and honest fallback reporting when dynamic syntax cannot be merged.
- Detection of all six official ESLint flat config filenames and native ESM, CJS, and TS portable plain-array scaffolding (without `eslint/config` imports).
- A dedicated day-2 `ai-guardrails sync` command with managed markers in both shared and dedicated AI rule files, guardrail-only `package.json` scripts, and pre-flight package manager availability checks.

Relevant modules:

- `package.json` (`dependencies.magicast: "^0.3.5"`)
- `src/cli/eslint-config-merge.ts` (`mergeEslintFlatConfig`, `detectConfiguredPreset`)
- `src/cli/profile.ts` (`detectProjectProfile`, `ESLINT_FLAT_CONFIG_FILES`, `needsJitiForTsConfig`)
- `src/cli/templates-eslint.ts` (`renderFrameworkEslintConfig`, `getEslintManualSnippet`)
- `src/cli/planner.ts` (`buildInitPlan`, `buildSyncPlan`)
- `src/cli/ai-rules.ts` (`planAiRuleActions` with managed markers for dedicated rule files)
- `src/cli.ts` (`runInit`, `runSync`)

## Considered Options

### Option 1: Keep zero runtime dependencies and never merge existing `eslint.config.*`

- **Pros**: Zero runtime dependencies in `package.json`.
- **Cons**: High brownfield onboarding friction; every repository with an existing ESLint flat config must manually edit its config file.
- **Rejected**: Hurts adoption in existing projects.

### Option 2: Add `magicast@^0.3.5` (dual CJS+ESM) strictly for CLI AST config merging with honest fallback

- **Pros**: Preserves user imports, rules, and comments across JS, MJS, CJS, and TS configs; works synchronously in CommonJS (`dist/cli.js`) on Node 18+; properly declares `source-map-js` in clean installs (unlike `0.4.0` which required undeclared `source-map`, and `0.5+` which is ESM-only); keeps the ESLint plugin entry point (`src/index.ts`) free of runtime dependencies; falls back cleanly to a format-matched manual snippet and manual-action warning on dynamic or unparseable configs.
- **Cons**: Adds `magicast` (and its 3 minimal parser/AST dependencies) to `package.json` `dependencies`.

## Decision

Adopt `magicast@^0.3.5` for CLI-only AST-based merging of existing ESLint flat configs while keeping the ESLint plugin runtime (`src/index.ts`) strictly zero-dependency:

- Parse and merge supported ESM, CJS, and TS flat config shapes (`export default [...]`, `defineConfig(...)`, `tseslint.config(...)`, `module.exports = [...]`, and top-level identifier-referenced arrays) with `.bak` backups.
- Fall back to a format-matched manual snippet and a manual-action warning (omitting the "Your project is now AI-safe." banner) whenever a config cannot be safely merged.
- Detect all six flat config filenames, support `--framework` and `--config-format`, emit portable plain-array flat configs without `eslint/config`, and provide `ai-guardrails sync` for day-2 AI rule preset updates.

## Consequences

- **Positive**: One-command brownfield onboarding without losing custom ESLint rules or comments.
- **Positive**: Core ESLint plugin execution (`dist/index.js` / `dist/index.mjs`) remains zero-dependency.
- **Trade-off**: Installing the package now pulls `magicast@^0.3.5` and its Babel parser dependencies for CLI support.
