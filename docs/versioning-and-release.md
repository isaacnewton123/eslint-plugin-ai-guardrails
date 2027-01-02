# Versioning and Release Guide

This project uses [Semantic Versioning](https://semver.org/) (`MAJOR.MINOR.PATCH`).

## Versioning Policy

| Change Type | Version Bump | Examples                                                       |
| ----------- | ------------ | -------------------------------------------------------------- |
| **PATCH**   | `x.x.+1`     | Bug fixes, docs-only fixes, non-breaking behavior adjustments  |
| **MINOR**   | `x.+1.0`     | New rules, new options, backward-compatible enhancements       |
| **MAJOR**   | `+1.0.0`     | Breaking changes to rule behavior, defaults, or public exports |

## Version Sync Requirement

Every version bump **must** update all three files together:

1. `package.json` (`"version"`)
2. `src/index.ts` (`plugin.meta.version`)
3. `CHANGELOG.md` (add a `## [<version>] - YYYY-MM-DD` section)

CI and the release workflow automatically enforce that `package.json` and `src/index.ts` (built `dist/index.js`) match via `npm run check:version`, and the release workflow additionally requires a matching `## [<version>]` heading in `CHANGELOG.md`.

## Maintainer Release Runbook

Releases are published automatically via GitHub Actions using **npm Trusted Publishing (OIDC)** — no `NPM_TOKEN` or long-lived secret is used.

### 1. Bump version and verify locally

Ensure your working tree is clean on `main`, then update `package.json`, `src/index.ts`, and `CHANGELOG.md` together and run the full verification suite:

```bash
npm run clean && npm run build
npm run lint
npm run check:version
npm test
npx publint
npx @arethetypeswrong/cli --pack
npm run test:smoke
```

Commit the version bump:

```bash
git add package.json package-lock.json src/index.ts CHANGELOG.md
git commit -m "chore(release): vX.Y.Z"
```

### 2. Push a `vX.Y.Z` tag

```bash
git tag vX.Y.Z
git push origin main --follow-tags
```

- Tags containing `-` (e.g. `v1.4.0-rc.1`) publish to npm under the `next` dist-tag and create a GitHub Pre-release. Website release sync is skipped for prereleases.
- Standard `vX.Y.Z` tags publish to `latest` with npm provenance (`--provenance --access public`), create a GitHub Release using the matching `CHANGELOG.md` section, and optionally dispatch a `plugin-released` event to `isaacnewton123/ai-guardrails-website` when the `WEBSITE_SYNC_TOKEN` secret is configured.

### 3. Approve the `npm-publish` environment in GitHub

Once the `validate` and `test` jobs pass in `.github/workflows/release.yml`, the `publish` job pauses at the `npm-publish` GitHub Environment gate. Review the run and approve deployment in the GitHub Actions UI to proceed with publishing and creating the GitHub Release.

You can also test the pipeline without publishing by running **Actions → Release → Run workflow** (`workflow_dispatch`) with `dry_run: true` (default).

### 4. One-Time Manual Setup (Owner)

Before the first automated release can succeed, the repository owner must complete this one-time configuration outside the codebase:

1. **GitHub Environment**: In repository **Settings → Environments**, create an environment named `npm-publish` and add required reviewers for manual release approval.
2. **npmjs.com Trusted Publisher**: On npmjs.com, go to package **Settings → Trusted publishing** and add a **GitHub Actions** publisher with:
   - **Organization / Owner**: `isaacnewton123`
   - **Repository**: `eslint-plugin-ai-guardrails`
   - **Workflow filename**: `release.yml`
   - **Environment name**: `npm-publish`
3. **After the first successful trusted publish**: On npmjs.com package Settings, disable token-based publishing so only Trusted Publishing (OIDC) can publish new versions.
4. **Website release sync secret (optional)**: In repository **Settings → Secrets and variables → Actions**, add a `WEBSITE_SYNC_TOKEN` repository secret (a token with repository dispatch permission for `isaacnewton123/ai-guardrails-website`) so `.github/workflows/release.yml` automatically triggers website version sync on stable releases. If unset, the dispatch step logs a notice and is skipped without failing the release.

> **Note:** Until the one-time npmjs.com Trusted Publisher setup above is completed, `.github/workflows/release.yml` will fail at the `publish` step. This is expected.

## Pre-publish Verification

Before every release, verify the package contents:

```bash
npm pack --dry-run
```

Expected output should include:

- `dist/index.js`, `dist/index.d.ts`, `dist/index.mjs`, and `dist/index.d.mts`
- `dist/rules/*.js` and `dist/rules/*.d.ts`
- `dist/configs/*.js` and `dist/configs/*.d.ts`
- `dist/cli.js`
- `docs/**/*.md`
- `README.md` and `LICENSE`

It should **not** include:

- `src/` (TypeScript source)
- `tests/`
- `node_modules/`
- `.stress-tests/`
