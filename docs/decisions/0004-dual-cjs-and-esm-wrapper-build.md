# ADR-0004: Dual CommonJS and ESM wrapper build output

## Status

Accepted

## Date

2026-04-12

## Context

ESLint plugins are consumed from both CommonJS (`eslint.config.cjs`, legacy `.eslintrc.*` plugin loading via `require()`) and native ES Modules (`eslint.config.mjs` or `"type": "module"` projects using `import aiGuardrails from 'eslint-plugin-ai-guardrails'`). Publishing only CommonJS causes awkward `.default` interop bugs in ESM or TypeScript `NodeNext` projects, while compiling two completely separate module trees risks dual-package hazards and complicates build configuration.

Relevant modules:

- `package.json` (`type: "commonjs"`, `main`, `types`, `exports`, `scripts.build`)
- `tsconfig.json`
- `scripts/postbuild-esm.js`
- `.github/workflows/ci.yml` (`publint`, `@arethetypeswrong/cli`, `test:smoke`)

## Considered Options

### Option 1: Compile CommonJS via `tsc` and generate thin ESM wrappers (`dist/index.mjs` and `dist/index.d.mts`)

- **Pros**: Single TypeScript compilation pass, no bundler dependency, zero dual-package state duplication (ESM re-exports the single CJS module instance), and clean default + named exports for both CJS and ESM with accurate TypeScript declarations.
- **Cons**: Requires a small post-build script (`scripts/postbuild-esm.js`) kept in sync with top-level exports (`rules`, `configs`, `flatConfigs`, `default`).

### Option 2: Dual `tsc` builds (separate `dist/cjs/` and `dist/esm/` trees)

- **Pros**: Pure native ESM execution without CJS interop wrapper.
- **Cons**: Doubles build output size, requires rewriting relative import extensions for ESM, and introduces dual-package hazard risks if loaded via both `require()` and `import()`.
- **Rejected**: Adds build complexity without meaningful benefit for a small ESLint plugin.

### Option 3: Introduce a bundler (`tsup`, `rollup`, `esbuild`)

- **Pros**: Automated dual output generation.
- **Cons**: Adds build-time bundler abstractions and can obscure stack traces or require extra type-emission config.
- **Rejected**: `tsc` plus a 36-line Node script is simpler, deterministic, and easy to audit.

## Decision

Compile TypeScript to CommonJS in `dist/` with `tsc -p tsconfig.json`, run `scripts/postbuild-esm.js` to emit `dist/index.mjs` and `dist/index.d.mts` wrapping `./index.js`, and declare conditional `import` / `require` subpaths in `package.json` `exports`. Validate the resulting package layout in CI with `publint`, `@arethetypeswrong/cli`, and `scripts/smoke-test.mjs`.

## Consequences

- **Positive**: Works seamlessly with `import` (`eslint.config.mjs`), `require()` (`eslint.config.cjs`), ESLint v8 plugin loading, and TypeScript `node16`/`nodenext`/`bundler` module resolution.
- **Positive**: Avoids dual-package state divergence because `dist/index.mjs` delegates directly to `dist/index.js`.
- **Trade-off**: Whenever a new top-level named export is added to `src/index.ts`, `scripts/postbuild-esm.js` must be updated to re-export it in `dist/index.mjs` and `dist/index.d.mts`.
