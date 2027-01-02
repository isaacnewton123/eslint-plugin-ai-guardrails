# Troubleshooting

Common issues and solutions for `eslint-plugin-ai-guardrails`.

---

## "ESLint couldn't find the plugin eslint-plugin-ai-guardrails"

The plugin is not installed in the consuming project.

**Fix**:

```bash
npm install --save-dev eslint-plugin-ai-guardrails
```

If you're developing this plugin repository itself, run `npm run build` before `npm run lint`. The repo's `eslint.config.mjs` loads the built `./dist/index.mjs` directly to dogfood `aiGuardrails.flatConfigs.recommended` on `src/`.

---

## "Cannot find module '@typescript-eslint/parser'"

The parser is a peer dependency and must be installed separately.

**Fix**:

```bash
npm install --save-dev @typescript-eslint/parser
```

> **Note**: As of v1.0.0, the plugin lazily loads the parser. It will not crash during installation even if the parser isn't installed yet. However, linting will fail without it.

---

## Rules are not firing on my `.ts` files

**Check 1**: Verify the files match the glob pattern. The recommended config only applies to `**/*.{ts,tsx,mts,cts}`. JavaScript files are excluded by design.

**Check 2**: For ESLint v9 / v10 flat config, make sure `eslint.config.mjs`/`eslint.config.js` (not `.eslintrc`) is being used. ESLint v9 and v10 ignore `.eslintrc` files.

**Check 3**: For ESLint v8, make sure you have `"parser": "@typescript-eslint/parser"` in your config.

---

## Does `npx eslint-plugin-ai-guardrails init` overwrite my existing configs?

No — by default, `npx eslint-plugin-ai-guardrails init` (and its `npx ai-guardrails init` alias) runs in **non-destructive safe mode**:

- Existing `vite.config.ts`, `tsconfig*.json`, legacy `.eslintrc*`, and custom AI rule files are **preserved** untouched across **Vite**, **Next.js**, **Elysia**, and **Generic** setups.
- For existing ESLint flat configs (`eslint.config.{js,mjs,cjs,ts,mts,cts}`), `init` safely **AST-merges** `eslint-plugin-ai-guardrails` (creating a `.bak` backup and preserving user rules and comments), or skips and prints format-matched copy-paste integration snippets when dynamic syntax cannot be safely merged.
- Existing `package.json` script keys are **preserved**; only missing scripts (using your detected package manager and `--max-warnings 0`) are added.
- Active AI assistants are auto-detected from repository markers (`AGENTS.md`, `CLAUDE.md`/`.claude/`, `.github/copilot-instructions.md`/`.github/instructions/`, `.cursor/`, `.windsurf/`, `.kiro/`), defaulting to root `AGENTS.md` when none are found. Shared and managed files are safely updated using managed markers, while custom dedicated files are preserved unless `--force` is passed.
- Before making any changes, the CLI displays the detected framework, resolved config format, and exact files affected and prompts `Proceed? (y/n)`.

Useful commands and flags:

- Preview changes without writing to disk or installing packages: `npx ai-guardrails init --dry-run`
- Run in CI or non-interactive shells without blocking on stdin: `npx ai-guardrails init --yes` (without `--yes`, non-interactive EOF stdin exits cleanly with usage instructions)
- Opt into replacing existing configs/scripts/AI rules (automatically creates `.bak` backups first): `npx ai-guardrails init --force`
- Override framework or ESLint config format (`auto`, `esm`, `cjs`, `ts`, `js`, `mjs`, `mts`, `cts`): `npx ai-guardrails init --framework nextjs --config-format ts`
- Target specific AI tools (`agents`, `claude`, `copilot`, `cursor`, `windsurf`, `kiro`, or `all`): `npx ai-guardrails init --ai-tools cursor,claude`
- Select an ESLint and AI guardrails preset (`relaxed`, `recommended`, or `strict`): `npx ai-guardrails init --preset strict`
- Sync AI assistant rule files later without touching scripts or dependencies: `npx ai-guardrails sync --preset strict`
- Skip AI rule files or dependency installation: `--skip-ai-rules`, `--skip-install`
- Show installed CLI version or usage help: `-v`/`--version`, `-h`/`--help`

---

## Warnings are shown but build still passes

You need `--max-warnings 0` in your lint script:

```json
{
  "scripts": {
    "lint": "eslint . --max-warnings 0"
  }
}
```

And gate your build on lint:

```json
{
  "scripts": {
    "build": "npm run lint && npm run typecheck && <build-step>"
  }
}
```

---

## ESLint v9 / v10 flat config: "Key 'plugins' is not an array"

You may be mixing ESLint v8 config syntax with v9 / v10 flat config. In flat config:

- ❌ `plugins: ["ai-guardrails"]` (v8 string array)
- ✅ `plugins: { "ai-guardrails": aiGuardrails }` (v9 / v10 object)

Use `aiGuardrails.flatConfigs.recommended` which handles this automatically.

---

## Peer dependency warnings during `npm install`

If you see peer dependency warnings like:

```
npm warn peer dep missing: eslint@^8.0.0, required by eslint-plugin-ai-guardrails
```

This is normal — the plugin supports ESLint v8, v9, and v10 via a flexible peer dependency range. As long as you have one of the supported versions installed, everything will work.

---

## TypeScript deprecation warnings in `tsconfig.json`

If you see TS6-series deprecation warnings, update your `tsconfig.json` to modern values:

```json
{
  "compilerOptions": {
    "moduleResolution": "bundler",
    "module": "ESNext"
  }
}
```

---

## Monorepo: Plugin not found in workspace packages

In monorepos, `eslint-plugin-ai-guardrails` must be installed in each workspace that runs ESLint, not just the root.

**Fix** (npm workspaces):

```bash
npm install --save-dev eslint-plugin-ai-guardrails -w packages/my-package
```

**Fix** (pnpm):

```bash
pnpm add -D eslint-plugin-ai-guardrails --filter my-package
```

---

## ESLint is slow on large projects

The `no-ai-obvious-comments` rule does per-line heuristic analysis, which adds a small overhead. On very large files (1000+ lines), consider:

1. Raising the `max-file-lines` limit to catch excessively large files first
2. Using `eslint --cache` to avoid re-linting unchanged files
3. Using `.eslintignore` or `ignores` in flat config to exclude generated files

---

## Still having issues?

[Open an issue](https://github.com/isaacnewton123/eslint-plugin-ai-guardrails/issues) with:

1. Your ESLint version (`npx eslint --version`)
2. Your Node.js version (`node --version`)
3. Your config file
4. The error message
