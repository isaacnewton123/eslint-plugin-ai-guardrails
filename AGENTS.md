# AGENTS.md

Instructions for coding agents and contributors working in `eslint-plugin-ai-guardrails`.

## Setup

Install dependencies from the repository root:

```bash
npm ci
# or for local development:
npm install
```

`npm install` automatically configures Husky pre-commit hooks via the `prepare` script.

## Required Verification Suite

Run all CI checks (matching `.github/workflows/ci.yml`) before pushing changes:

```bash
# 1. Build TypeScript and CJS/ESM entrypoints (must run before lint and package checks)
npm run build

# 2. Typecheck all source and test files (src/ and tests/)
npm run typecheck

# 3. Verify formatting with Prettier (run `npm run format` to auto-fix)
npm run format:check

# 4. Lint TypeScript and JavaScript files with zero warnings (dogfoods ./dist/index.mjs)
npm run lint

# 5. Verify package.json version matches built plugin.meta.version
npm run check:version

# 6. Validate package exports with publint
npx publint --pack npm

# 7. Validate TypeScript types with @arethetypeswrong/cli (requires Node >= 20)
npx @arethetypeswrong/cli --pack

# 8. Run tarball smoke tests (ESLint v9/v10 flat config, ESLint v8 legacy eslintrc, typed eslint.config.ts, and CLI bins)
npm run test:smoke

# 9. Run Jest unit and integration tests (with coverage threshold checks)
npm test
npm run test:coverage
```

### Important Notes

- **Build first**: `npm run build` must run before `npm run lint`, `npm run check:version`, `npx publint --pack npm`, `npx @arethetypeswrong/cli --pack`, and `npm run test:smoke`. `eslint.config.mjs` dogfoods `./dist/index.mjs` on `src/**/*.ts`.
- **Node version**: CI runs on Node 18, 20, and 22 (`engines.node >= 18.0.0`). `npx @arethetypeswrong/cli --pack` requires Node 20 or newer and is skipped on Node 18 in CI.
- **Pre-commit hooks**: `.husky/pre-commit` blocks disallowed artifacts (`test-output.txt`, `bun.lock`, `bun.lockb`, `*.log`, `*.tgz`) and runs `lint-staged` (`prettier --write` and `eslint --max-warnings 0` on staged `.ts`, `.js`, and `.mjs` files; `prettier --write` on staged `.json`, `.md`, `.yml`, and `.yaml` files).
- **Compatibility**: Keep `peerDependencies.eslint` at `^8.0.0 || ^9.0.0 || ^10.0.0`, preserve `src/configs/recommended.ts` and `src/rules/utils/source-code.ts`, and do not weaken or disable `ai-guardrails/*` rules in `src/`.
