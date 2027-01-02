# Contributing to AI Guardrails

Thank you for helping improve `eslint-plugin-ai-guardrails`. This guide focuses on maximum efficiency and zero boilerplate to get you building quickly.

## Architecture & Folder Structure

```
src/
  index.ts                  # Core plugin entry (exports rules & flatConfigs)
  cli.ts                    # CLI execution script (npx eslint-plugin-ai-guardrails init)
  configs/
    recommended.ts          # Legacy (ESLint v8) recommended preset
  rules/                    # Individual linting rules
    max-file-lines.ts
    max-function-lines.ts
    no-orphan-todos.ts
    no-ai-obvious-comments.ts
    utils/
      source-code.ts        # Shared `resolveSourceCode(context)` helper (ESLint v8/v9 compat)
  cli/
    templates.ts            # Framework-specific config generation (Next.js, Vite, etc.)
    utils.ts                # Project auto-detection logic
    ai-rules.ts             # Scaffolding logic for .cursorrules / .windsurfrules
    colors.ts               # ANSI terminal color helpers
    json.ts                 # `JsonPrimitive` / `JsonValue` type aliases
docs/
  decisions/                # Architecture Decision Records (ADRs) — see docs/decisions/README.md
  rules/                    # Individual rule documentation
tests/                      # Jest test suite
```

## Adding New Framework Support to the CLI

If you want the `init` command to automatically configure a new framework (e.g., SvelteKit, Express), follow these 3 steps:

1. **Detection**: Update `src/cli/utils.ts` -> `detectProject()` to identify the framework via dependencies or unique files (e.g., `svelte.config.js`).
2. **Templates**: Open `src/cli/templates.ts` and add a new framework object to `TPLS`. Include the appropriate `eslintConfigMjs` template and the correct `packageScripts` (for linting and building).
3. **Execution**: In `src/cli.ts`, map the newly detected framework boolean to the template you created in Step 2.

## Type-Safety Conventions

This project keeps the source free of ambiguous type annotations (no bare `any`, `unknown`, or empty `{}` in public surfaces). When adding or modifying rules and CLI helpers, prefer the shared utilities:

- **`resolveSourceCode(context)`** from `src/rules/utils/source-code.ts` — use this inside any `create(context)` to obtain a `TSESLint.SourceCode`. It works under both ESLint v8 (`context.getSourceCode()`) and ESLint v9 (`context.sourceCode`) without `as unknown as` casts.
- **`JsonValue`** from `src/cli/json.ts` — use this instead of `unknown` when accepting JSON-serializable input (e.g., for `writeJson()` or arbitrary `package.json` fields).

## Local Testing

Before submitting a PR, ensure all quality checks pass. The CI pipeline (`.github/workflows/ci.yml`) runs the full verification suite below:

```bash
npm install

# 1. Compile TypeScript and generate CJS/ESM outputs (must run before lint & package checks)
npm run build

# 2. Ensure TypeScript and JavaScript files are warning-free (dogfoods ./dist/index.mjs)
npm run lint

# 3. Verify package.json version matches built plugin.meta.version
npm run check:version

# 4. Validate package exports
npx publint --pack npm

# 5. Validate TypeScript types (requires Node 20 or newer; skipped on Node 18 in CI)
npx @arethetypeswrong/cli --pack

# 6. Run tarball smoke tests (ESLint v9 flat config, ESLint v8 eslintrc, and CLI bins)
npm run test:smoke

# 7. Run all Jest unit and integration tests
npm test
```

> **Note**: `npm run build` must run before `npm run lint` on a fresh checkout because `eslint.config.mjs` dogfoods the built plugin at `./dist/index.mjs` against `src/**/*.ts`.

## Pre-Commit Hooks

Running `npm install` automatically sets up Git hooks via Husky (`prepare` script). On every `git commit`, `.husky/pre-commit`:

1. Blocks stray artifacts (`test-output.txt`, `bun.lock`, `bun.lockb`, `*.log`, `*.tgz`) from being committed.
2. Runs `lint-staged` with `eslint --max-warnings 0` on staged `.ts`, `.js`, and `.mjs` files.

## PR Guidelines

- Write tests for new rules or CLI logic.
- Record significant architectural decisions (new presets, compatibility changes, build/packaging changes, security constraints, or rule design trade-offs) by adding a numbered ADR in [`docs/decisions/`](docs/decisions/README.md) using [`docs/decisions/0000-template.md`](docs/decisions/0000-template.md).
- Keep PRs focused on a single issue or feature.
- Run the full local verification suite above (all 7 checks). If they pass, you're ready to submit!
