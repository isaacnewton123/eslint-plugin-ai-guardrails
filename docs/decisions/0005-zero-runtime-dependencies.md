# ADR-0005: Zero runtime dependencies for the ESLint plugin

## Status

Partially superseded by [ADR-0009](0009-cli-v2-ast-config-merge-and-sync.md) (the ESLint plugin entry point remains zero-dependency; the CLI uses `magicast` for AST-based ESLint config merging)

## Date

2026-04-12

## Context

`eslint-plugin-ai-guardrails` runs inside user development environments, pre-commit hooks, and CI pipelines, and also provides an `init` CLI (`dist/cli.js`). Adding runtime third-party packages (`chalk`, `commander`, `fs-extra`, `semver`, etc.) increases install size, slows down `npx` execution, expands the supply-chain attack surface, and risks transitive dependency conflicts across diverse Node.js projects.

Relevant modules:

- `package.json` (no `dependencies` field; `engines.node: ">=18.0.0"`)
- `src/cli/colors.ts` (ANSI color helpers without `chalk`)
- `src/cli/options.ts` (CLI argument parsing without `commander`/`yargs`)
- `src/cli/utils.ts` (uses only `node:fs`, `node:path`, `node:child_process`)
- `src/cli.ts` (uses `node:readline/promises`)

## Considered Options

### Option 1: Zero runtime dependencies (Node.js built-ins + peerDependencies only)

- **Pros**: Minimal install footprint, fast `npx` startup, zero transitive runtime CVEs, and full control over filesystem and terminal behavior.
- **Cons**: Small utilities (ANSI coloring, CLI flag parsing, safe filesystem wrappers) must be written and tested in-house.

### Option 2: Depend on common CLI/utility packages (`chalk`, `commander`, `fs-extra`, `@typescript-eslint/utils`)

- **Pros**: Less boilerplate for CLI parsing and styling.
- **Cons**: Pulls dozens of transitive dependencies into every user's `node_modules`, introduces CJS/ESM mismatch issues with ESM-only packages like `chalk` v5, and enlarges supply-chain audit scope.
- **Rejected**: The plugin and CLI only need standard Node.js `>=18` APIs and TypeScript types (`@typescript-eslint/utils` is used as a `devDependency` for type annotations only).

## Decision

Keep `eslint-plugin-ai-guardrails` strictly free of runtime `dependencies` in `package.json`. Implement all plugin rules and CLI helpers using Node.js `>=18` standard library modules (`node:fs`, `node:path`, `node:child_process`, `node:readline/promises`) and keep `@typescript-eslint/utils` in `devDependencies` for compile-time types only.

## Consequences

- **Positive**: Fast installs and `npx` invocations with minimal supply-chain surface.
- **Positive**: No transitive CJS/ESM compatibility surprises across Node 18, 20, and 22.
- **Trade-off**: Contributors must avoid importing runtime code from `devDependencies` in `src/` (only `import type` or lazy `require('@typescript-eslint/parser')` for the optional peer dependency is permitted).
