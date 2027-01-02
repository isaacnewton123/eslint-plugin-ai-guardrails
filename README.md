# eslint-plugin-ai-guardrails

<p align="center">
  <img src="https://raw.githubusercontent.com/isaacnewton123/ai-guardrails-website/refs/heads/main/public/logo.webp" alt="AI Guardrails Logo" width="200" />
</p>

#

[![npm version](https://img.shields.io/npm/v/eslint-plugin-ai-guardrails)](https://www.npmjs.com/package/eslint-plugin-ai-guardrails)
[![CI](https://img.shields.io/github/actions/workflow/status/isaacnewton123/eslint-plugin-ai-guardrails/ci.yml?branch=main&label=CI&logo=github)](https://github.com/isaacnewton123/eslint-plugin-ai-guardrails/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/eslint-plugin-ai-guardrails)](./LICENSE)
[![typescript](https://img.shields.io/badge/built%20with-TypeScript-3178C6)](https://www.typescriptlang.org/)
[![eslint](https://img.shields.io/badge/ESLint-v8%20%7C%20v9%20%7C%20v10-4B32C3)](https://eslint.org/)
[![node](https://img.shields.io/badge/node-%3E%3D18-339933)](https://nodejs.org/)
[![website](https://img.shields.io/badge/website-eslint--ai--guardrails.vercel.app-blue)](https://eslint-ai-guardrails.vercel.app/)
[![Sponsor](https://img.shields.io/badge/sponsor-isaacnewton123-ea4aaa?logo=githubsponsors)](https://github.com/sponsors/isaacnewton123)

**ESLint guardrails for AI-assisted codebases.**

🌐 **Website & Docs:** [https://eslint-ai-guardrails.vercel.app](https://eslint-ai-guardrails.vercel.app/)

Stop AI-generated code from becoming long-term tech debt. `eslint-plugin-ai-guardrails` enforces structure-first linting rules that catch the patterns AI coding tools get wrong most often.

---

## Why AI Guardrails?

AI coding assistants (Copilot, Cursor, ChatGPT, Claude, etc.) are incredibly productive — but they introduce predictable quality drift:

| Problem                | What AI Does                                           | What Guardrails Catches                                                  |
| ---------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------ |
| **God files**          | Keeps appending to one file instead of splitting       | `max-file-lines` warns when a file exceeds 300 lines                     |
| **God functions**      | Generates monolithic functions with everything inlined | `max-function-lines` warns when a function exceeds 50 lines              |
| **Orphan TODOs**       | Leaves `TODO` / `FIXME` / `HACK` with no tracking      | `no-orphan-todos` errors without a link or deadline                      |
| **Redundant comments** | Adds massive blocks of unnecessary explanations        | `no-ai-obvious-comments` enforces max density (20%), length, and quality |

These aren't style nitpicks — they're the exact patterns that turn a productive AI-assisted sprint into months of refactoring.

---

## Compatibility

| Requirement                   | Supported Versions        |
| ----------------------------- | ------------------------- |
| **Node.js**                   | `>=18.0.0`                |
| **ESLint**                    | `v8.x` · `v9.x` · `v10.x` |
| **TypeScript**                | `>=5.0.0`                 |
| **@typescript-eslint/parser** | `v6.x` · `v7.x` · `v8.x`  |

> **TypeScript-only** — this plugin applies to `.ts`, `.tsx`, `.mts`, and `.cts` files. If your project isn't using TypeScript, this plugin is not the right fit.

### Tested With

This plugin is integration-tested against these framework configurations:

- ✅ **Vite + React + TypeScript** (ESLint v9 / v10 flat config)
- ✅ **Next.js** (ESLint v9 / v10 flat config with `@eslint/js` + `typescript-eslint`)
- ✅ **NestJS** (ESLint v9 / v10 flat config with strict overrides)
- ✅ **Express + TypeScript** (ESLint v8 legacy `.eslintrc`)
- ✅ **ESM projects** (`"type": "module"` with `eslint.config.mjs`)
- ✅ **CJS projects** (`require()` with `eslint.config.cjs`)
- ✅ **Monorepo workspaces** (npm / pnpm / yarn workspaces)

### Support Matrix

| Framework     | Status | CLI `init` Support    |
| ------------- | ------ | --------------------- |
| **Elysia**    | Native | Full                  |
| **Next.js**   | Native | Full                  |
| **Vite**      | Native | Full                  |
| **NestJS**    | Basic  | Partial (In Progress) |
| **Express**   | Basic  | Partial (In Progress) |
| **SvelteKit** | Basic  | Partial (In Progress) |

---

## Installation

```bash
# npm
npm install --save-dev eslint-plugin-ai-guardrails @typescript-eslint/parser

# pnpm
pnpm add -D eslint-plugin-ai-guardrails @typescript-eslint/parser

# yarn
yarn add -D eslint-plugin-ai-guardrails @typescript-eslint/parser

# bun
bun add -d eslint-plugin-ai-guardrails @typescript-eslint/parser
```

---

## 🚀 Quick Setup

### One-command setup (recommended)

```bash
npx eslint-plugin-ai-guardrails init
# or using the short alias:
npx ai-guardrails init
```

By default, `init` runs in **non-destructive safe mode**:

1. Detects your framework (**Next.js**, **Vite**, **Elysia**, or **Generic**), package manager (`npm`, `pnpm`, `yarn`, or `bun`), module format, and existing ESLint flat config across all six official filenames (`eslint.config.js`, `eslint.config.mjs`, `eslint.config.cjs`, `eslint.config.ts`, `eslint.config.mts`, `eslint.config.cts`) in ESLint lookup order.
2. Shows a plan of the detected framework, resolved config format, and exact files affected before prompting.
3. Safely **AST-merges** `eslint-plugin-ai-guardrails` into supported existing flat configs (creating a `.bak` backup and preserving user rules and comments), or falls back to a format-matched manual snippet and manual-action warning when dynamic syntax cannot be safely merged. Creates portable plain-array flat configs (ESM, CJS, or TS; automatically adding `jiti` on Node.js `<24.3.0` for TypeScript configs) when none exists.
4. Adds only missing guardrail-scoped `lint` (`eslint . --max-warnings 0`) and `typecheck` (`tsc --noEmit`) scripts while **preserving existing `package.json` script keys**, and prints optional build-chaining hints.
5. Probes package manager availability before mutating workspace files, installs missing devDependencies, auto-detects active AI assistants (`AGENTS.md`, `CLAUDE.md`/`.claude/`, `.github/copilot-instructions.md`/`.github/instructions/`, `.cursor/`, `.windsurf/`, `.kiro/`), and generates or safely merges preset-synced AI guardrail instructions using managed markers (defaulting to root `AGENTS.md` when no markers are found).

### Day-2 AI rule syncing (`sync`)

Keep all shared and dedicated AI assistant rule files aligned when changing presets without touching `package.json` scripts or running package installs:

```bash
npx ai-guardrails sync --preset strict
```

#### CLI flags

| Flag                    | Description                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `-y`, `--yes`           | Skip the interactive confirmation prompt (required for non-interactive shells/CI)                                 |
| `--dry-run`             | Preview all planned creations, merges, skips, backups, script changes, and installs without touching disk         |
| `--force`               | Overwrite existing configs, scripts, legacy `.eslintrc*`, and custom dedicated AI rules (creates `.bak` backups)  |
| `--framework <name>`    | Override detected framework (`vite`, `nextjs`, `elysia`, or `generic`)                                            |
| `--config-format <fmt>` | Target ESLint config format (`auto`, `esm`, `cjs`, `ts`, `js`, `mjs`, `mts`, or `cts`; adds `jiti` on Node <24.3) |
| `--ai-tools <list>`     | Target specific AI tools (`agents`, `claude`, `copilot`, `cursor`, `windsurf`, `kiro`, or `all`)                  |
| `--preset <name>`       | ESLint and AI guardrails preset (`relaxed`, `recommended`, or `strict`; default: `recommended`)                   |
| `--skip-ai-rules`       | Skip detecting and generating AI assistant rule files                                                             |
| `--skip-install`        | Skip installing missing devDependencies                                                                           |
| `-v`, `--version`       | Show package version                                                                                              |
| `-h`, `--help`          | Show CLI usage and flag help                                                                                      |

```bash
# Preview planned changes without modifying files
npx ai-guardrails init --dry-run

# Generate a native CommonJS or TypeScript flat config
npx ai-guardrails init --config-format cjs
npx ai-guardrails init --config-format ts

# Configure specific AI tools with the strict preset
npx ai-guardrails init --ai-tools cursor,claude,agents --preset strict

# Sync AI rule files to a new preset on day 2
npx ai-guardrails sync --preset strict --yes

# Run unattended in CI or scripts
npx ai-guardrails init --yes --skip-ai-rules

# Opt into replacing existing templates (saves .bak backups first)
npx ai-guardrails init --force
```

### ESLint v9 / v10 — Flat Config (recommended)

```js
// eslint.config.mjs
import aiGuardrails from 'eslint-plugin-ai-guardrails';

export default [
  aiGuardrails.flatConfigs.recommended
  // Also available: aiGuardrails.flatConfigs.relaxed, aiGuardrails.flatConfigs.strict
];
```

### ESLint v8 — Legacy Config

```json
// .eslintrc.json
{
  "parser": "@typescript-eslint/parser",
  "plugins": ["ai-guardrails"],
  "extends": ["plugin:ai-guardrails/recommended"]
}
```

Available presets for both ESLint v9 / v10 (`flatConfigs`) and ESLint v8 (`extends`):

- `relaxed`: softer line limits (`500`/`80`) with all rules at `warn`
- `recommended`: balanced defaults (`300`/`50`, `no-orphan-todos` as `error`)
- `strict`: tighter limits (`200`/`30`), required TODO deadlines, and all rules at `error`

---

## Rules

| Rule                                                             | Default | Type       | Suggestions | Description                                                                               |
| ---------------------------------------------------------------- | ------- | ---------- | ----------- | ----------------------------------------------------------------------------------------- |
| [`max-file-lines`](docs/rules/max-file-lines.md)                 | `warn`  | suggestion | No          | Prevent files from exceeding 300 lines                                                    |
| [`max-function-lines`](docs/rules/max-function-lines.md)         | `warn`  | suggestion | No          | Prevent functions/methods from exceeding 50 lines                                         |
| [`no-orphan-todos`](docs/rules/no-orphan-todos.md)               | `error` | problem    | Yes         | Require `TODO`/`FIXME`/`HACK` to include a tracking reference and catch expired deadlines |
| [`no-ai-obvious-comments`](docs/rules/no-ai-obvious-comments.md) | `warn`  | problem    | Yes         | Enforce configurable comment density, length, and quality constraints                     |

### Custom Configuration

```json
{
  "rules": {
    "ai-guardrails/max-file-lines": ["warn", { "max": 250 }],
    "ai-guardrails/max-function-lines": ["warn", { "max": 40 }],
    "ai-guardrails/no-orphan-todos": ["error", { "requireReference": true, "requireDate": true }],
    "ai-guardrails/no-ai-obvious-comments": "warn"
  }
}
```

---

## CI / Build Enforcement

Fail the build on any lint warning or error:

```json
{
  "scripts": {
    "lint": "eslint . --max-warnings 0",
    "typecheck": "tsc --noEmit",
    "build": "npm run lint && npm run typecheck && <your-build-step>"
  }
}
```

This guarantees:

- Any ESLint warning or error fails the pipeline
- Any TypeScript error fails the pipeline

---

## Integrations

Ready-to-copy setup guides for popular frameworks:

- [Vite + React](docs/integrations.md#-vite--react--typescript)
- [Next.js](docs/integrations.md#-nextjs--typescript)
- [NestJS](docs/integrations.md#nestjs--typescript)
- [Express](docs/integrations.md#express--typescript)
- [Elysia / Hono](docs/integrations.md#-elysia--hono--bun--typescript)
- [SvelteKit](docs/integrations.md#sveltekit--typescript)
- [Monorepos](docs/integrations.md#monorepo-turborepo--pnpm--npm-workspaces)

See also:

- [Configuration Guide](docs/configuration.md)
- [Troubleshooting](docs/troubleshooting.md)

---

## Development

```bash
git clone https://github.com/isaacnewton123/eslint-plugin-ai-guardrails.git
cd eslint-plugin-ai-guardrails
npm install
npm run build
npm run lint
npm test
```

See:

- [Architecture Decisions (ADRs)](docs/decisions/README.md)
- [Contributing Guide](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Changelog](CHANGELOG.md)
- [Versioning & Release](docs/versioning-and-release.md)
- [Security Policy](SECURITY.md)

---

## Roadmap

- **Phase 1 (Done)**: Core rules (`max-file-lines`, `max-function-lines`, `no-orphan-todos`, `no-ai-obvious-comments`), ESLint v8/v9/v10 support, CLI `init` for Vite/Next.js/Elysia.
- **Phase 2 (In Progress)**: CLI Optimization for NestJS, Express, and SvelteKit.
- **Phase 3 (Future)**: AI Hallucination Guard, Automated CI Bot.

---

## 🤝 Contributions

A massive thank you to everyone who has helped build and improve AI Guardrails!

<a href="https://github.com/isaacnewton123/eslint-plugin-ai-guardrails/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=isaacnewton123/eslint-plugin-ai-guardrails" />
</a>

---

## Creator

**Hanif Maulana (Isaac Newton)**

- Website: [eslint-ai-guardrails.vercel.app](https://eslint-ai-guardrails.vercel.app/)
- GitHub: [github.com/isaacnewton123](https://github.com/isaacnewton123)
- X: [x.com/isaac_newton252](https://x.com/isaac_newton252)
- Facebook: [facebook.com/hanif.maulana.108](https://www.facebook.com/hanif.maulana.108/)
- LinkedIn: [linkedin.com/in/hanif-maulana-210b4721b](https://www.linkedin.com/in/hanif-maulana-210b4721b/)
- Instagram: [instagram.com/hanifmaulana2](https://www.instagram.com/hanifmaulana2/)

## Support

If this plugin saves you from AI-generated chaos, consider supporting development:

- Ko-fi: [ko-fi.com/isaacnewton1](https://ko-fi.com/isaacnewton1)
- Trakteer: [trakteer.id/isaacnewton1/link](https://trakteer.id/isaacnewton1/link)
- Github: [github.com/sponsors/isaacnewton123](https://github.com/sponsors/isaacnewton123)

---

## License

[MIT](LICENSE) — Built with care for maintainable AI-assisted development.
