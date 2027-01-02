# ADR-0011: AI tool auto-detection, marker-delimited merging, and preset threshold sync

## Status

Accepted

## Date

2027-01-02

## Context

Previously, `ai-guardrails init` generated a fixed set of AI rule files with hardcoded `recommended` rule limits and skipped all existing AI rule files in default safe mode (`ADR-0007`). This created three usability problems:

1. Repositories were cluttered with rule files for AI assistants they did not use, while missing support for newer conventions (`AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md`, `.cursor/rules/`, `.windsurf/rules/`, `.kiro/steering/`).
2. Projects that already maintained an `AGENTS.md`, `CLAUDE.md`, or `.github/copilot-instructions.md` had their AI rules completely skipped in safe mode, forcing manual copy-paste even though these files are shared instruction documents designed to hold multiple sections.
3. Users selecting `--preset relaxed` or `--preset strict` received AI instructions that still quoted `recommended` thresholds (`300` file lines, `50` function lines), causing AI coding assistants to follow outdated limits.

Relevant modules (PR #33):

- `src/cli/ai-rules.ts` (`VALID_AI_TOOLS`, `AI_GUARDRAILS_START_MARKER`, `AI_GUARDRAILS_END_MARKER`, `renderAiInstruction`, `wrapGuardrailsBlock`, `mergeGuardrailsSection`, `detectAiTools`, `planAiRuleActions`, `applyAiRuleActions`)
- `src/cli/options.ts` (`--ai-tools`, backward-compatible `--ai-rules`, `--preset`)
- `src/cli/planner.ts` (`buildInitPlan`, `planAiRules`)
- `src/cli/executor.ts`
- `src/cli/reporter.ts`
- `src/cli/templates.ts`
- `src/configs/presets.ts` (`PRESET_RULES`, `VALID_PRESETS`)
- `tests/cli-init.test.ts`

## Considered Options

### Option 1: Auto-detect 6 AI tools, merge shared files via HTML comment markers with `.bak` backups, and render thresholds from `PRESET_RULES`

- **Pros**: Generates only relevant AI rule files (falling back to `AGENTS.md` when no tool markers exist) while allowing explicit override via `--ai-tools` (or `--ai-rules`); safely updates shared instruction files (`AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md`) in place without clobbering user content and always writes a `.bak` backup before merging; keeps AI instructions automatically synchronized with `PRESET_RULES[preset]`; remains zero-dependency (`ADR-0005`) and confined via `resolveSafePath()` (`ADR-0006`).
- **Cons**: Introduces a `merge` action in default safe mode for existing shared AI rule files, refining the earlier "skip all existing AI rule files" rule in `ADR-0007`.

### Option 2: Keep skipping all existing AI rule files in safe mode and require `--force` to update them

- **Pros**: Zero file modifications to any existing file in safe mode.
- **Cons**: Running `--force` on a shared `AGENTS.md` or `CLAUDE.md` would overwrite custom repository instructions, while skipping forces manual merging on every repo that already has agent docs.
- **Rejected**: Marker-delimited merging with `.bak` backups is both safer and more ergonomic for shared Markdown files than either skipping or full-file overwrites.

### Option 3: Always generate rule files for all six AI assistants

- **Pros**: No detection heuristics needed.
- **Cons**: Pollutes repositories with unused `.cursor/`, `.windsurf/`, `.kiro/`, `CLAUDE.md`, and `.github/copilot-instructions.md` files.
- **Rejected**: Auto-detection with an explicit `--ai-tools all` opt-in avoids unwanted repository clutter.

## Decision

Implement multi-tool auto-detection, marker-delimited shared-file merging, and preset-synced instruction rendering in `src/cli/ai-rules.ts` and `src/cli/options.ts`:

- **Auto-detection for six AI tools** (`VALID_AI_TOOLS`: `agents`, `claude`, `copilot`, `cursor`, `windsurf`, `kiro`) in `detectAiTools()`:
  - `agents`: `AGENTS.md`
  - `claude`: `CLAUDE.md` or `.claude/`
  - `copilot`: `.github/copilot-instructions.md` or `.github/instructions/`
  - `cursor`: `.cursor/`
  - `windsurf`: `.windsurf/`
  - `kiro`: `.kiro/`
  - Fall back to `['agents']` (`AGENTS.md`) when no markers are found; allow explicit selection via `--ai-tools <list|all>` (and backward-compatible `--ai-rules`).
- **Shared vs. dedicated file handling** in `planToolAction()` and `applyAiRuleActions()`:
  - **Shared files** (`AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md`): wrap generated instructions between `<!-- ai-guardrails:start -->` and `<!-- ai-guardrails:end -->`. When the file already exists, `mergeGuardrailsSection()` replaces the existing marker block or appends a new block without altering surrounding user prose, skips idempotently if already up to date, and writes a `.bak` backup via `backupFile()` before merging even in default safe mode.
  - **Dedicated files** (`.cursor/rules/ai-guardrails.mdc`, `.windsurf/rules/ai-guardrails.md`, `.kiro/steering/ai-guardrails.md`): preserve `ADR-0007` safe-mode behavior—create when missing, skip when existing unless `--force` is passed (writing a `.bak` backup before overwriting).
- **Preset threshold synchronization**: `renderAiInstruction(preset)` derives `max-file-lines`, `max-function-lines`, and `no-orphan-todos` requirements directly from `PRESET_RULES[preset]` (`src/configs/presets.ts`), driven by `--preset <relaxed|recommended|strict>`.

## Consequences

- **Positive**: Existing `AGENTS.md`, `CLAUDE.md`, and `.github/copilot-instructions.md` files receive idempotent, reversible guardrail updates in default safe mode without losing custom team instructions.
- **Positive**: AI rule instructions stay in sync with ESLint preset thresholds (`relaxed`, `recommended`, `strict`) from a single source of truth (`PRESET_RULES`).
- **Negative / Trade-offs**: Users who manually remove one of the HTML comment markers in a shared file will have a new managed block appended on the next `init` run (recoverable via the `.bak` backup).
- **Follow-up**: Cross-reference this ADR from `ADR-0007` so contributors understand the distinction between shared AI rule file merging and strict skip-unless-`--force` handling for configs and dedicated AI rule files.
