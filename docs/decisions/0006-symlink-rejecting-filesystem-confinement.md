# ADR-0006: Symlink-rejecting filesystem confinement in CLI path handling

## Status

Accepted

## Date

2026-04-12

## Context

The `ai-guardrails init` CLI reads `package.json`, checks for lockfiles and legacy `.eslintrc*` configs, creates backup files (`.bak`), writes configuration and AI rule files, and removes legacy configs under `--force`. Running a scaffolding CLI in an untrusted or symlink-heavy workspace poses path-traversal and symlink-escape risks (for example, a malicious `.eslintrc.json` or `.cursorrules` symlink pointing to `~/.ssh/config` or `/etc/passwd`).

Relevant modules:

- `src/cli/utils.ts` (`resolveSafePath`, `assertSafePathSegments`, `ensureSafeParentDir`, `readFileNoFollow`, `writeText`, `removeFileIfExists`, `backupFile`)
- `tests/cli-safe-fs.test.ts`

## Considered Options

### Option 1: Strict workspace confinement with segment-by-segment symlink rejection and `O_NOFOLLOW`

- **Pros**: Prevents path traversal (`..`), null-byte injection, workspace-root overwrites, intermediate directory symlinks, and TOCTOU symlink-following on reads/writes via `fs.constants.O_NOFOLLOW`.
- **Cons**: Legitimate symlinked config files (e.g., a symlinked `eslint.config.mjs` shared across monorepo packages) are rejected with an explicit error rather than followed.

### Option 2: Basic `path.resolve` prefix check (`resolved.startsWith(cwd)`)

- **Pros**: Simple one-line check.
- **Cons**: Vulnerable to prefix-collision bugs (`/app` vs `/app-other`) and completely bypassed by symlinks inside the workspace pointing outside.
- **Rejected**: Insufficient against symlink-based file disclosure or overwrite attacks.

### Option 3: Follow symlinks if `fs.realpathSync` stays inside workspace

- **Pros**: Allows intra-workspace symlinks.
- **Cons**: Still permits race conditions between `realpathSync` and `open`, and adds complexity around whether backup/removal should act on the link or the target.
- **Rejected**: Refusing all symlinks is simpler, more predictable, and safer by default.

## Decision

Route every CLI filesystem operation through `resolveSafePath()` and its companions in `src/cli/utils.ts`:

- Reject empty paths, null bytes, workspace-root targets, and any path escaping `fs.realpathSync(cwd)`.
- Walk every path segment with `fs.lstatSync()` and `fs.realpathSync()` to reject symbolic links and non-directory intermediates.
- Open files for reading and writing with `fs.constants.O_NOFOLLOW` (converting `ELOOP` into a clear refusal error) and verify `lstatSync` before `fs.unlinkSync`.

## Consequences

- **Positive**: Strong defense-in-depth against path traversal and symlink-escape attacks during `init`, covered by `tests/cli-safe-fs.test.ts`.
- **Trade-off**: Workspaces that intentionally symlink generated config files cannot be overwritten in place by `init` and will receive an explicit `Refusing to follow symbolic link` error.

## Addendum (2027-01-02)

**Scoped read-only exception for monorepo package-manager detection**: `detectPackageManager()` in `src/cli/package-manager.ts` (`L75-L91`, added in PR #30) walks ancestor directories upward from `cwd` until it encounters a `.git` entry or reaches the filesystem root. In each visited directory, it performs read-only checks—reading `package.json` solely to parse the `packageManager` field and calling `fs.lstatSync()` to check for lockfile entries (`pnpm-lock.yaml`, `yarn.lock`, `bun.lock`, `bun.lockb`, `package-lock.json`)—without `resolveSafePath()` confinement. All CLI writes, `.bak` backups, file removals, and project configuration reads remain strictly confined to `cwd` with symlink rejection via `resolveSafePath()` in `src/cli/utils.ts`.
