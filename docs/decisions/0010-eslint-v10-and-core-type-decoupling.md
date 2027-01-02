# ADR-0010: ESLint v10 support and `eslint` core public type decoupling

## Status

Accepted

## Date

2027-01-02

## Context

`ADR-0002` established dual ESLint v8 and v9 support (`peerDependencies.eslint: "^8.0.0 || ^9.0.0"`), while public plugin exports in `src/index.ts` and `src/configs/presets.ts` relied on types from `@typescript-eslint/utils`. With ESLint v10 released, two issues surfaced for downstream consumers:

1. Projects upgrading to ESLint v10 could not install `eslint-plugin-ai-guardrails` without peer dependency warnings or overrides because `peerDependencies.eslint` stopped at `^9.0.0`.
2. Emitting `@typescript-eslint/utils` types in `dist/index.d.ts` and `dist/index.d.mts` coupled downstream TypeScript `eslint.config.ts` users to `@typescript-eslint/utils` (which is not a runtime dependency under `ADR-0005` and may be absent or on a different major version than the consumer's `eslint` package).

Relevant modules (PR #32):

- `package.json` (`peerDependencies.eslint: "^8.0.0 || ^9.0.0 || ^10.0.0"`)
- `src/index.ts` (`ESLint`, `Linter`, `Rule` imports from `'eslint'`; `rules`, `configs`, `flatConfigs`, default `plugin` export)
- `src/configs/presets.ts` (`Linter.RulesRecord`, `Linter.LegacyConfig`, `createLegacyConfig`, `cloneRules`)
- `src/configs/recommended.ts`
- `src/rules/utils/source-code.ts` (`resolveSourceCode`)
- `scripts/smoke-test.mjs`
- `tests/integration.test.ts`

## Considered Options

### Option 1: Expand `peerDependencies.eslint` to v8/v9/v10 and decouple public types to `eslint` core

- **Pros**: Allows ESLint v8 (legacy), v9 (flat config), and v10 (flat config) consumers to use a single release; eliminates `@typescript-eslint/utils` from emitted public `.d.ts` / `.d.mts` files so typed `eslint.config.ts` works with only `eslint` installed; preserves `ADR-0005` (zero runtime dependencies) while keeping `@typescript-eslint/utils` as a `devDependency` for internal rule authoring.
- **Cons**: Requires casting internal rule modules to `GuardrailsRuleModule` (`Rule.RuleModule & { meta: NonNullable<Rule.RuleModule['meta']> }`) at the `src/index.ts` boundary and verifying ESLint v8, v9, and v10 compatibility in smoke tests.

### Option 2: Keep `@typescript-eslint/utils` in public type signatures and add it to `peerDependencies`

- **Pros**: Avoids boundary type casts in `src/index.ts`.
- **Cons**: Forces every downstream consumer to install a compatible `@typescript-eslint/utils` version just to type-check `eslint.config.ts`, and couples public plugin types to `@typescript-eslint/utils` release timelines for ESLint v10.
- **Rejected**: Breaks frictionless typed flat-config usage and increases peer dependency conflicts.

### Option 3: Drop ESLint v8 support when adding ESLint v10

- **Pros**: Removes legacy `.eslintrc` config builders and the `context.getSourceCode()` compatibility shim.
- **Cons**: Breaking change for existing ESLint v8 repositories that have not migrated to flat config yet.
- **Rejected**: Compatibility cost remains small and well-isolated in `src/configs/presets.ts` and `src/rules/utils/source-code.ts`.

## Decision

Supersede `ADR-0002` by supporting ESLint v8, v9, and v10 in a single package release and decoupling all public type exports to `eslint` core:

- Set `peerDependencies.eslint` in `package.json` to `"^8.0.0 || ^9.0.0 || ^10.0.0"`.
- Import public plugin, config, parser, and rule types (`ESLint`, `Linter`, `Rule`) exclusively from `'eslint'` in `src/index.ts`, `src/configs/presets.ts`, and `src/configs/recommended.ts`.
- Keep `@typescript-eslint/utils` strictly as a `devDependency` for internal rule implementation (`src/rules/*.ts`), preserving `ADR-0005`'s zero-runtime-dependency guarantee and keeping `@typescript-eslint/utils` out of emitted public declaration files (`dist/index.d.ts` and `dist/index.d.mts`).
- Retain `plugin.configs.{relaxed,recommended,strict}` for ESLint v8 legacy configs, `plugin.flatConfigs.{relaxed,recommended,strict}` for ESLint v9/v10 flat configs, and `resolveSourceCode(context)` in `src/rules/utils/source-code.ts`.
- Verify ESLint v8, v9/v10 flat configs, and typed `eslint.config.ts` consumption in `scripts/smoke-test.mjs` and `tests/integration.test.ts`.

## Consequences

- **Positive**: Downstream projects on ESLint v8, v9, and v10 can install and type-check the plugin without needing `@typescript-eslint/utils` installed.
- **Positive**: The ESLint plugin runtime (`src/index.ts`) remains zero-dependency (`ADR-0005`, as refined for the CLI in `ADR-0009`), with `@typescript-eslint/utils` scoped exclusively to `devDependencies`.
- **Negative / Trade-offs**: `src/index.ts` maintains a narrow type cast (`as unknown as GuardrailsRuleModule`) between internal `@typescript-eslint/utils` rule definitions and public `eslint` core `Rule.RuleModule` types.
- **Follow-up**: Keep `npx publint --pack npm`, `npx @arethetypeswrong/cli --pack`, and `npm run test:smoke` in CI to guard against accidental `@typescript-eslint/utils` leakage into public `.d.ts` / `.d.mts` exports or regressions across ESLint v8/v9/v10.
