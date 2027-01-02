# Security Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| 1.x     | ✅ Active |
| < 1.0   | ❌ No     |

## Reporting a Vulnerability

If you discover a security vulnerability in `eslint-plugin-ai-guardrails`, please report it responsibly.

**Do not open a public GitHub issue for security vulnerabilities.**

Instead, please report vulnerabilities privately through [GitHub's private vulnerability reporting](https://github.com/isaacnewton123/eslint-plugin-ai-guardrails/security/advisories/new).

### What to include

- Description of the vulnerability
- Steps to reproduce
- Potential impact
- Suggested fix (if any)

### Response timeline

- **Acknowledgment**: within 48 hours
- **Assessment**: within 7 days
- **Fix release**: as soon as practical, typically within 14 days

## Scope

This package ships two distinct development-only surfaces:

### ESLint plugin runtime

- Runs only during development/CI (not in production bundles)
- Operates offline and does not make network requests
- Does not access sensitive data
- Does not execute arbitrary code beyond ESLint rule evaluation

### Interactive `init` CLI (`npx eslint-plugin-ai-guardrails init`)

- Reads and writes project configuration files strictly confined to the workspace root while refusing symbolic links (`src/cli/utils.ts`)
- Invokes `ensureDeps` and `runCommand` (`src/cli/utils.ts`), which spawn the detected package manager (`npm`, `pnpm`, `yarn`, or `bun`) via `spawnSync` to install missing devDependencies, performing network requests and package installation steps

The primary security concerns are supply chain integrity (ensuring the published package matches the source repository) and safe local file/command handling in the `init` CLI.

## Best Practices

- Always install from npm: `npm install --save-dev eslint-plugin-ai-guardrails`
- Verify the package integrity using `npm audit`
- Pin dependency versions in `package-lock.json`
