# ADR-0009: Live website documentation tracks only the published npm version

## Status

Accepted

## Date

2027-01-02

## Context

`eslint-plugin-ai-guardrails` and `ai-guardrails-website` live in separate repositories. Previously, documentation updates for unreleased rule options, presets, editor suggestions, and CLI flags landed on `ai-guardrails-website` `main` before the corresponding `eslint-plugin-ai-guardrails` release was published to npm. Because `ai-guardrails-website` deploys continuously from `main`, developers installing the latest published npm release copied documented configurations that failed ESLint schema validation or referenced missing CLI flags, while the web Playground silently dropped unsupported options.

Relevant modules:

- `eslint-plugin-ai-guardrails`: `.github/workflows/release.yml`, `docs/versioning-and-release.md`, `docs/rules/*.md`, `docs/configuration.md`, `docs/decisions/`
- `ai-guardrails-website`: `package.json`, `scripts/check-version-sync.mjs`, `scripts/sync-plugin-release.mjs`, `.github/workflows/ci.yml`, `.github/workflows/sync-plugin-release.yml`, `content/docs/*.mdx`

## Considered Options

### Option 1: Pin live website docs to the published npm version installed in `ai-guardrails-website/package.json`

- **Pros**: Every documented rule option, preset, and CLI example on the live website matches what `npm install eslint-plugin-ai-guardrails` delivers. CI in `ai-guardrails-website` can verify rule option keys offline against the installed `node_modules/eslint-plugin-ai-guardrails` schemas on every pull request, and `sync-plugin-release.mjs` updates `dependencies["eslint-plugin-ai-guardrails"]` and flags upstream `docs/rules/`, `docs/configuration.md`, and `docs/decisions/` diffs only after a release ships.
- **Cons**: Unreleased features merged on plugin `main` are documented in `eslint-plugin-ai-guardrails/docs/` first and appear on `ai-guardrails-website` only when the corresponding npm release is published.

### Option 2: Document plugin `main` continuously on the live website

- **Pros**: Website docs reflect upcoming changes immediately upon PR merge in the plugin repo.
- **Cons**: Breaks onboarding whenever `main` is ahead of npm; developers hit schema errors and missing flags on clean installs.
- **Rejected**: Directly caused the v1.4.0 vs. v1.5.0 documentation drift incident.

### Option 3: Host multi-versioned documentation (e.g. `latest` and `next` doc trees)

- **Pros**: Allows previewing unreleased docs without breaking stable users.
- **Cons**: Adds significant maintenance overhead and search/SEO duplication for a focused 4-rule plugin.
- **Rejected**: Premature complexity; repository `docs/` already serves as the source of truth for unreleased `main`.

## Decision

Live documentation on `ai-guardrails-website` must track **only** the published npm version of `eslint-plugin-ai-guardrails` installed in `ai-guardrails-website/package.json`:

- Unreleased feature documentation lands in `eslint-plugin-ai-guardrails/docs/` alongside the code.
- `ai-guardrails-website/scripts/check-version-sync.mjs` enforces offline in CI that `dependencies["eslint-plugin-ai-guardrails"]` satisfies `package.json` `version` and that every rule option documented in `content/docs/*.mdx` exists in the installed `node_modules/eslint-plugin-ai-guardrails` rule schemas.
- `ai-guardrails-website/scripts/sync-plugin-release.mjs` and `.github/workflows/sync-plugin-release.yml` bump the plugin dependency, refresh `package-lock.json`, and list upstream diffs in `docs/rules/`, `docs/configuration.md`, and `docs/decisions/` when a stable plugin release is published.

## Consequences

- **Positive**: Eliminates schema-error onboarding failures and silent Playground option fallbacks caused by premature website doc updates.
- **Positive**: Offline schema verification in CI catches accidental doc drift on every website pull request without network dependencies.
- **Trade-off**: Maintainers must publish a plugin release before merging website docs that reference newly added rule options.
