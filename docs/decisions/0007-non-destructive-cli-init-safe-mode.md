# ADR-0007: Non-destructive CLI `init` safe mode with previews, `.bak` backups, and explicit `--force`

## Status

Partially superseded by [ADR-0009](0009-cli-v2-ast-config-merge-and-sync.md) (non-destructive previews, `.bak` backups, and `--force` remain in place; safe mode now performs AST-based merging on supported `eslint.config.*` files with honest fallback)

## Date

2026-04-12

## Context

Earlier versions of `ai-guardrails init` warned once and unconditionally overwrote existing `vite.config.ts`, `tsconfig*.json`, `eslint.config.*`, and `package.json` scripts while deleting legacy `.eslintrc*` files. In existing projects with customized Vite plugins, TypeScript compiler options, or build scripts, destructive defaults caused accidental data loss and discouraged teams from running `init`. Non-interactive CI environments also needed deterministic behavior without hanging on stdin prompts.

Relevant modules:

- `src/cli.ts` (`runInit`, `confirmProceed`)
- `src/cli/options.ts` (`parseCliArgs`, `formatUsage`)
- `src/cli/planner.ts` (`buildInitPlan`, `InitPlan`)
- `src/cli/executor.ts` (`executeInitPlan`)
- `src/cli/reporter.ts` (`printPlanSummary`, `printManualHints`)
- `src/cli/utils.ts` (`backupFile`)
- `tests/cli-init.test.ts`

## Considered Options

### Option 1: Plan-first non-destructive safe mode by default, with `--dry-run`, `--yes`, and `--force` (with `.bak` backups)

- **Pros**: Safe to run on mature repositories; creates only missing files and missing `package.json` script keys; prints an exact plan before prompting; prints copy-paste merge snippets for skipped files; creates `.bak` backups before any `--force` overwrite or legacy removal; fails fast on non-interactive EOF stdin unless `--yes` or `--dry-run` is passed.
- **Cons**: Requires manual merging when a project already has an `eslint.config.*` or `vite.config.ts` and the user does not pass `--force`.

### Option 2: Keep destructive full-file overwrites by default

- **Pros**: Minimal code; guarantees generated templates match plugin expectations verbatim.
- **Cons**: Destroys custom user configuration without recovery if the workspace is not clean in Git.
- **Rejected**: Unacceptable risk of data loss in existing repositories.

### Option 3: Automatic AST merging of `vite.config.ts` and `eslint.config.*`

- **Pros**: Could patch existing JS/TS config files in place.
- **Cons**: Violates zero runtime dependencies (ADR-0005), is brittle across arbitrary config styles (factory functions, conditional exports, custom wrappers), and risks producing broken configs.
- **Rejected**: High complexity and fragility compared to skipping existing files and printing clear merge snippets.

## Decision

Split `ai-guardrails init` into a pure planning phase (`buildInitPlan` in `src/cli/planner.ts`), a reporting phase (`printPlanSummary` / `printManualHints` in `src/cli/reporter.ts`), and an execution phase (`executeInitPlan` in `src/cli/executor.ts`):

- Default to **non-destructive safe mode**: create missing files, add missing `package.json` scripts, and skip existing configs, scripts, legacy `.eslintrc*` files, and AI rule files while printing copy-paste integration hints.
- Support `--dry-run` to inspect the full plan without modifying disk or installing packages.
- Support `--yes` / `-y` for unattended execution, and exit non-zero on non-interactive EOF stdin if neither `--yes` nor `--dry-run` was supplied.
- Require explicit `--force` to overwrite existing files/scripts or remove legacy `.eslintrc*` files, always writing a `.bak` backup via `backupFile()` before mutating or removing an existing file.
- Support `--skip-ai-rules` and `--skip-install` for granular control.

## Consequences

- **Positive**: Developers can safely evaluate `init` on existing repositories using `--dry-run` or default safe mode without losing custom configs.
- **Positive**: Separating planning from execution makes CLI behavior straightforward to unit-test (`tests/cli-init.test.ts`).
- **Trade-off**: Users with existing `eslint.config.*` or `vite.config.ts` files must either apply the printed snippet manually or explicitly opt into `--force`.

## Addendum (2027-01-02)

See [ADR-0011](0011-ai-tool-detection-marker-merge-and-preset-sync.md) for a targeted refinement to AI rule file handling in default safe mode: shared Markdown instruction files (`AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md`) are updated via idempotent marker-delimited merging (`<!-- ai-guardrails:start -->` / `<!-- ai-guardrails:end -->`) with a `.bak` backup created before writing, rather than being skipped unconditionally. See also [ADR-0009](0009-cli-v2-ast-config-merge-and-sync.md) for subsequent CLI v2 AST-based merging of `eslint.config.*` files and managed markers in dedicated AI rule files.
