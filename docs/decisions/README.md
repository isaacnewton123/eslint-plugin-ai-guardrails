# Architecture Decision Records (ADRs)

This directory stores Architecture Decision Records (ADRs) for `eslint-plugin-ai-guardrails`. Each ADR documents a significant technical decision, the context and constraints behind it, the alternatives considered, and the resulting trade-offs.

## Index

| ADR                                                            | Title                                                                                      | Status                           |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | -------------------------------- |
| [0000](0000-template.md)                                       | ADR Template                                                                               | Template                         |
| [0001](0001-typescript-only-file-globs.md)                     | TypeScript-only file globs in config presets                                               | Accepted                         |
| [0002](0002-dual-eslint-v8-and-v9-support.md)                  | Dual ESLint v8 (legacy) and v9 (flat config) support                                       | Superseded by ADR-0010           |
| [0003](0003-lazy-typescript-parser-resolution.md)              | Lazy `@typescript-eslint/parser` resolution                                                | Accepted                         |
| [0004](0004-dual-cjs-and-esm-wrapper-build.md)                 | Dual CommonJS and ESM wrapper build output                                                 | Accepted                         |
| [0005](0005-zero-runtime-dependencies.md)                      | Zero runtime dependencies for the ESLint plugin                                            | Partially superseded by ADR-0009 |
| [0006](0006-symlink-rejecting-filesystem-confinement.md)       | Symlink-rejecting filesystem confinement in CLI path handling                              | Accepted                         |
| [0007](0007-non-destructive-cli-init-safe-mode.md)             | Non-destructive CLI `init` safe mode with previews, `.bak` backups, and explicit `--force` | Partially superseded by ADR-0009 |
| [0008](0008-configurable-comment-and-todo-heuristics.md)       | Configurable heuristic design for `no-ai-obvious-comments` and `no-orphan-todos`           | Accepted                         |
| [0009](0009-cli-v2-ast-config-merge-and-sync.md)               | CLI v2 AST-based ESLint flat config merging, multi-format scaffolding, and `sync`          | Accepted                         |
| [0010](0010-eslint-v10-and-core-type-decoupling.md)            | ESLint v10 support and `eslint` core public type decoupling                                | Accepted                         |
| [0011](0011-ai-tool-detection-marker-merge-and-preset-sync.md) | AI tool auto-detection, marker-delimited merging, and preset threshold sync                | Accepted                         |
| [0012](0012-website-docs-track-published-npm-version.md)       | Live website documentation tracks only the published npm version                           | Accepted                         |

## Lifecycle

ADRs follow the lifecycle `Proposed -> Accepted -> (Superseded by ADR-XXXX | Deprecated)`:

- Never delete accepted ADRs; they preserve historical context.
- When an architectural decision changes, create a new numbered ADR that references and supersedes the prior record, and update the status in both the old ADR and the index table above.

## Adding a New ADR

1. Copy [`0000-template.md`](0000-template.md) to `NNNN-short-kebab-title.md` using the next sequential 4-digit number.
2. Fill in the Status, Date, Context, Considered Options, Decision, and Consequences sections, citing the relevant source files.
3. Add a row to the Index table in this file in the same pull request.
