# Changelog

All notable changes to this project are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.5.0] - 2027-01-02

### Added

- **Configurable `no-ai-obvious-comments` options & editor suggestions (#22, #25)**: Added 13 configurable options (`maxLineLength`, `maxDensity`, `maxSmallFileDensity`, `smallFileLineThreshold`, `maxDocstringLines`, `maxInlineLines`, `ignoreUrls`, `ignorePattern`, `checkDensity`, `checkLineLength`, `checkVerticalLimits`, `checkCommentedOutCode`, `checkObviousComments`) and opt-in ESLint editor suggestions (`hasSuggestions: true`) for `commentedOutCode` and `obviousComment`.
- **Enhanced `no-orphan-todos` options, deadlines & editor suggestions (#22, #25, #40)**: Added `checkExpired`, `referencePatterns`, and `terms` options, built-in Jira/Linear ticket key matching (`ENG-412`), improved TODO deadline handling, and opt-in placeholder editor suggestions for `orphanTodo`.
- **Built-in `relaxed` and `strict` presets (#22, #33)**: Exported `relaxed` and `strict` presets alongside `recommended` on both `configs` (ESLint v8 legacy) and `flatConfigs` (ESLint v9/v10 flat config), plus rule `meta.docs.url` links.
- **CLI v2: AST config merge, multi-format scaffolding & day-2 `sync` (#20, #33, #42)**: Added non-destructive safe mode (`--yes`/`-y`, `--dry-run`, `--force` with `.bak` backups, `--skip-ai-rules`, `--skip-install`), AI assistant auto-detection (`--ai-tools`, `--preset`), AST-based ESLint flat config merging (`magicast`), multi-format config scaffolding, and day-2 `sync`.
- **ESLint v10 support & decoupled public types (#32)**: Expanded `peerDependencies.eslint` to `^8.0.0 || ^9.0.0 || ^10.0.0` and decoupled public plugin types to `eslint` core types.
- **Dev tooling & contributor workflow (#11, #23)**: Upgraded dev tooling to ESLint v9 flat config (`eslint.config.mjs`) with plugin dogfooding on `src/**/*.ts`, added Husky + `lint-staged` pre-commit hooks, Prettier/EditorConfig, test typechecking, Jest coverage gates, expanded `CONTRIBUTING.md`, and added `AGENTS.md`.
- **CI hardening & Dependabot (#10, #34)**: Pinned GitHub Actions to commit SHAs, tightened workflow permissions and timeouts, gated website sync dispatch to stable releases, and added `.github/dependabot.yml`.

### Changed

- **`no-ai-obvious-comments` hardening, O(log n) vertical limits & full-file AST pairing (#41)**: Hardened comment heuristics and classification (linear-time commented-out code scanning, rationale/"Why" comment and directive/JSDoc exemptions, `ignorePattern` coverage across width/code/obvious checks), replaced linear docstring scans with O(log n) vertical limit checks, and expanded obvious-comment pairing across full-file AST targets (functions, class methods, nested blocks, control flow, object properties, and JSX elements).
- **`max-function-lines` expression-body arrows, wrapped names & comment-only skipping (#31, #40)**: Counted multi-line expression-body arrow functions, improved wrapped function name detection, and updated `skipComments` to skip only comment-only lines rather than code lines with trailing inline comments.
- **Rule heuristics, doc URLs & CLI ergonomics (#25, #40)**: Refined rule heuristics, tightened diagnostic reporting spans, aligned rule documentation URLs, and improved CLI `init` ergonomics.
- **Performance optimizations (#8)**: Replaced quadratic line counting and AST scanning with O(1) prefix-sum effective-line queries (`src/rules/utils/effective-lines.ts`) and lazy cached AST token traversal (`src/rules/utils/comment-ast.ts`).
- **Preset constants & lazy parser loading (#7)**: Shared `TYPESCRIPT_FILE_GLOBS` and `RECOMMENDED_RULES` across v8 and v9 presets and lazily cached `@typescript-eslint/parser` resolution on `flatConfigs`.
- **CLI file I/O hardening (#9)**: Added workspace path confinement, segment-by-segment symlink checks, and `O_NOFOLLOW` guards to CLI filesystem helpers (`src/cli/utils.ts`), backed by dedicated CLI safety and template tests.

### Fixed

- **CLI Node 18 compatibility & Next.js ignores (#29)**: Replaced newer path helpers with Node 18-compatible equivalents, ignored the Next.js `out` directory in generated configs, and added framework ESLint smoke tests.
- **CLI package manager & color handling (#30)**: Added ancestor directory package manager detection (`src/cli/package-manager.ts`) and honored the `NO_COLOR` environment variable.

### Internal

- **Export JSDoc & governance docs (#21, #35, #37)**: Added full export JSDoc coverage with an `eslint-plugin-jsdoc` lint gate, agent instructions, repository governance documentation, and updated README logo link to `ai-guardrails-website`.
- **Formatting, typecheck & coverage gates (#23)**: Added Prettier and EditorConfig formatting, test suite typechecking, and Jest coverage thresholds in CI.
- **Docs alignment, ADRs & consistency tests (#24, #36, #39, #42)**: Aligned rule documentation, added Architecture Decision Records (`docs/decisions/`) with automated ADR index checks, added `tests/docs-consistency.test.ts`, and added optional website release sync.
- **Release workflow sync guard (#34)**: Restricted website sync dispatch in `.github/workflows/release.yml` to stable releases only.
- **Dependency updates (#12, #13, #15, #16, #18, #19, #27, #28)**: Updated GitHub Actions (`actions/checkout` v7.0.1, `actions/setup-node` v7.2.0) and devDependencies (`jest`, `@types/jest`, `eslint`, `@arethetypeswrong/cli`, `@typescript-eslint/*`, `ts-jest`, `@types/node`, `globals`, `lint-staged`).

## [1.4.0] - 2026-12-03

> No rule behavior, defaults, or thresholds changed in this release.

### Added

- **Dual CJS/ESM `exports` map**: Added an explicit `exports` map in `package.json` with a thin ESM wrapper (`dist/index.mjs` + `dist/index.d.mts` generated at build time) exposing `default`, `rules`, `configs`, and `flatConfigs` alongside CommonJS `dist/index.js`, and marked `@typescript-eslint/parser` as an optional peer dependency.
- **Second CLI bin alias**: Registered `eslint-plugin-ai-guardrails` alongside `ai-guardrails` in `package.json` `bin`, matching `npx eslint-plugin-ai-guardrails init`.
- **Tarball smoke test (`npm run test:smoke`)**: Packs a release tarball, installs it into clean fixtures, verifies ESLint flat config reports `ai-guardrails/max-function-lines`, and verifies both CLI bins run cleanly.
- **Version-sync guard (`npm run check:version`)**: Enforces in CI and release validation that `package.json` version matches `plugin.meta.version` in built `dist/index.js`.

### Fixed

- **Executable CLI binary**: Normalized `dist/cli.js` to an LF shebang and set POSIX executable permissions (`chmod 0755`) in postbuild, backed by a CLI build test.
- **Package export linting with npm**: Removed stray `bun.lock`, ignored `bun.lock`/`bun.lockb`, and passed `--pack npm` to `publint` in workflows so CI does not crash with `spawn bun ENOENT`.

### Internal

- **Build and CI gates**: Separated `build` from `lint`, added cross-platform `clean` and `prepack`, and wired `publint`, `@arethetypeswrong/cli`, `check:version`, and `test:smoke` into CI.
- **Trusted Publishing release workflow (`.github/workflows/release.yml`)**: Automated tag-driven (`v*.*.*`) releases using npm Trusted Publishing (OIDC) with `--provenance` and no long-lived `NPM_TOKEN`, gated by the `npm-publish` GitHub Environment, plus GitHub Release creation from `CHANGELOG.md`.

## [1.3.2] - 2026-05-11

### Internal

- **Type-safety refactor**: Eliminated ambiguous `unknown` and `as unknown as` cast annotations across the plugin source. No public API or rule behavior changes.
  - New `src/cli/json.ts` exports `JsonPrimitive` / `JsonValue` types now used by `PackageJson` and `writeJson()` instead of `unknown`.
  - New `src/rules/utils/source-code.ts` exports `resolveSourceCode(context)`, replacing the duplicated `(context as unknown as { sourceCode?: TSESLint.SourceCode })` shim in all four rules.
  - `loadParser()` in `src/index.ts` now returns `TSESLint.Linter.ParserModule | undefined` instead of `unknown`; the `as unknown as PluginWithMeta` double-cast on the plugin object was removed via a `PluginBase = Omit<PluginWithMeta, 'flatConfigs'>` intermediate type.
  - `no-ai-obvious-comments` AST walker now uses a typed `AstChild` union and an `isAstNode` type predicate, eliminating the `as TSESTree.Node` casts in the traversal.
- **Test suite**: now 61 tests (up from 60); all green.

## [1.3.1] - 2026-05-10

### Fixed

- **CLI Initialization**: Corrected an issue where running `init` on an Elysia project generated Next.js package scripts instead of the correct `bun run` commands.

## [1.3.0] - 2026-05-10

### Added

- **Smart CLI Initialization System (`npx eslint-plugin-ai-guardrails init`)**:
  - Auto-detects frameworks (Vite, Next.js, Elysia, NestJS) and applies optimal config templates.
  - Generates comprehensive baseline setups including `eslint.config.js/mjs`, `tsconfig.json`, and automatic `vite-plugin-checker` wiring.
  - Intelligently patches `package.json` to inject necessary `lint`, `typecheck`, and `build` scripts without overwriting user data.
  - Interactive safety prompts prevent accidental destructive overwrites.
- **Automated AI Rules Scaffolding (AI Cages)**:
  - The CLI now automatically generates and formats strict AI guardrail instructions for `.windsurf/rules/ai-guardrails.md`, `.cursor/rules/ai-guardrails.md`, `.agents/rules/ai-guardrails.md`, and `.kiro/steering/ai-guardrails.md`.
  - Injects a zero-tolerance "AI Cage" prompt to ensure future AI-generated code conforms strictly to project limitations (no redundant comments, strict lines limits).

### Changed

- **Comprehensive Comment Quality Linter**: The `no-ai-obvious-comments` rule has been completely overhauled from an absolute ban to a nuanced, professional-grade linter:
  - **Density Control**: Enforces maximum comment limits (20% for large files, 30% for files under 50 lines).
  - **Horizontal Limits**: Fails if any individual comment line exceeds 80 characters.
  - **Vertical Limits**: Allows 10 consecutive lines for docstrings but only 3 lines for inline logic.
  - **Content Heuristics**: Detects commented-out code snippets and flags redundant explanations that merely repeat the code's token logic.
- **Max Function Lines Rule**: The `max-function-lines` rule now sets `skipComments` to `true` by default, ensuring comment blocks do not unfairly trigger line-limit violations.

## [1.2.0] - 2026-05-07

### Changed

- Version bump to `1.2.0` for npm release publication.

## [1.1.0] - 2026-05-07

### Changed

- CLI initializer now creates `eslint.config.mjs` for new projects and preserves existing `lint`/`build` scripts.
- CLI initializer now skips `tsconfig.json` updates when the file exists but contains invalid JSON, preventing destructive overwrites.
- Documentation updated to reflect non-destructive `init` behavior and `.mjs` flat-config defaults.
- Added `.stress-tests/` multi-framework failure harness for validating that guardrail violations break builds as expected.

## [1.0.1] - 2026-05-07

### Changed

- Updated `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, and documentation links for the project website and synced `plugin.meta.version`.

## [1.0.0] - 2026-05-07

### Added

- **4 ESLint rules** for AI-assisted codebase quality:
  - `max-file-lines` — prevent god files (default: 300 lines)
  - `max-function-lines` — prevent god functions (default: 50 lines)
  - `no-orphan-todos` — require tracking references on TODO/FIXME/HACK
  - `no-ai-obvious-comments` — detect redundant comments that repeat code
- **CLI initializer** (`npx eslint-plugin-ai-guardrails init`) with auto-detection for:
  - Package managers (npm, pnpm, yarn, bun)
  - Frameworks (Vite, Next.js, NestJS, Elysia)
  - Automatic `vite-plugin-checker` wiring
  - `tsconfig.json` strict baseline creation
- **ESLint v8 support** — legacy `.eslintrc` config via `plugin:ai-guardrails/recommended`
- **ESLint v9 support** — flat config via `aiGuardrails.flatConfigs.recommended`
- **Plugin metadata** — `plugin.meta.name` and `plugin.meta.version` for ESLint v9
- **Lazy parser loading** — `@typescript-eslint/parser` loaded on demand to prevent crashes during installation
- **CJS/ESM interop** — `flatConfigs` accessible via both `require()` and `import default`
- **Comprehensive test suite** — 60 tests covering all rules, edge cases, and plugin exports
- **Integration-tested** against ESLint v8 legacy, v9 flat CJS, v9 flat ESM, and framework-specific configs
- **CI workflow** — GitHub Actions with Node 18, 20, 22 matrix
- **Full documentation** — rule docs, configuration guide, integrations for 7+ frameworks, troubleshooting

### Changed

- CLI config template now uses standard flat config array export (compatible with all ESLint v9 versions)
- Version bumped from 0.1.0 to 1.0.0 for production release

[Unreleased]: https://github.com/isaacnewton123/eslint-plugin-ai-guardrails/compare/v1.5.0...HEAD
[1.5.0]: https://github.com/isaacnewton123/eslint-plugin-ai-guardrails/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/isaacnewton123/eslint-plugin-ai-guardrails/compare/v1.3.2...v1.4.0
[1.3.2]: https://github.com/isaacnewton123/eslint-plugin-ai-guardrails/compare/v1.3.1...v1.3.2
[1.3.1]: https://github.com/isaacnewton123/eslint-plugin-ai-guardrails/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/isaacnewton123/eslint-plugin-ai-guardrails/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/isaacnewton123/eslint-plugin-ai-guardrails/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/isaacnewton123/eslint-plugin-ai-guardrails/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/isaacnewton123/eslint-plugin-ai-guardrails/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/isaacnewton123/eslint-plugin-ai-guardrails/releases/tag/v1.0.0
