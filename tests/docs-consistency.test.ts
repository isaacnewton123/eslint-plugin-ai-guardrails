import fs from 'node:fs';
import path from 'node:path';
import { Linter } from 'eslint';
import * as tseslintParser from '@typescript-eslint/parser';
import plugin, { rules } from '../src/index';
import { RECOMMENDED_RULES } from '../src/configs/presets';
import { formatUsage } from '../src/cli/options';
import { VALID_AI_TOOLS } from '../src/cli/ai-rules';

const REPO_ROOT = path.resolve(__dirname, '..');
const PACKAGE_JSON_PATH = path.join(REPO_ROOT, 'package.json');
const README_PATH = path.join(REPO_ROOT, 'README.md');
const DOCS_DIR = path.join(REPO_ROOT, 'docs');
const CONFIGURATION_DOC_PATH = path.join(DOCS_DIR, 'configuration.md');
const TROUBLESHOOTING_DOC_PATH = path.join(DOCS_DIR, 'troubleshooting.md');
const RULES_DOCS_DIR = path.join(DOCS_DIR, 'rules');
const DECISIONS_DIR = path.join(DOCS_DIR, 'decisions');
const DECISIONS_README_PATH = path.join(DECISIONS_DIR, 'README.md');

type RuleName = keyof typeof rules;

const RULE_NAMES = Object.keys(rules) as RuleName[];

const getRecommendedSeverity = (ruleName: RuleName): string => {
  const entry = RECOMMENDED_RULES[`ai-guardrails/${ruleName}`];
  return Array.isArray(entry) ? String(entry[0]) : String(entry);
};

const stripFencedCodeBlocks = (markdown: string): string => {
  const lines = markdown.split(/\r?\n/u);
  const kept: string[] = [];
  let inFence = false;

  for (const line of lines) {
    if (/^\s*```/u.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (!inFence) {
      kept.push(line);
    }
  }

  return kept.join('\n');
};

/**
 * Reproduce GitHub's markdown heading slugger (github-slugger) so internal
 * README and docs anchor links are validated offline.
 */
const slugifyGitHubHeading = (rawHeading: string): string => {
  const cleaned = rawHeading
    .trim()
    .replace(/\[([^\]]+)\]\([^)]+\)/gu, '$1')
    .replace(/[`*_~]/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/ /gu, '-');

  return cleaned;
};

const extractHeadingSlugs = (markdown: string): Set<string> => {
  const nonCode = stripFencedCodeBlocks(markdown);
  const slugs = new Set<string>();
  const counts = new Map<string, number>();

  for (const line of nonCode.split(/\r?\n/u)) {
    const match = /^#{1,6}\s+(.+?)\s*#*$/u.exec(line);
    if (!match) {
      continue;
    }

    const base = slugifyGitHubHeading(match[1]);
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    slugs.add(seen === 0 ? base : `${base}-${seen}`);
  }

  return slugs;
};

interface CodeBlockByHeading {
  heading: string;
  lang: string;
  code: string;
}

const extractTsCodeBlocksBySubheading = (markdown: string): CodeBlockByHeading[] => {
  const lines = markdown.split(/\r?\n/u);
  const blocks: CodeBlockByHeading[] = [];
  let currentHeading = '';
  let inFence = false;
  let fenceLang = '';
  let buffer: string[] = [];

  for (const line of lines) {
    if (!inFence) {
      const headingMatch = /^###\s+(.+)$/u.exec(line);
      if (headingMatch) {
        currentHeading = headingMatch[1].trim();
        continue;
      }

      const fenceStart = /^```([a-zA-Z0-9_-]*)\s*$/u.exec(line);
      if (fenceStart) {
        inFence = true;
        fenceLang = fenceStart[1].toLowerCase();
        buffer = [];
      }
      continue;
    }

    if (/^```\s*$/u.test(line)) {
      if (fenceLang === 'ts' || fenceLang === 'tsx' || fenceLang === 'typescript') {
        blocks.push({
          heading: currentHeading,
          lang: fenceLang,
          code: buffer.join('\n')
        });
      }
      inFence = false;
      fenceLang = '';
      buffer = [];
      continue;
    }

    buffer.push(line);
  }

  return blocks;
};

const lintRuleExample = (
  ruleName: RuleName,
  code: string,
  options?: Record<string, unknown>
): Linter.LintMessage[] => {
  const linter = new Linter({ configType: 'flat' });
  const ruleEntry: Linter.RuleEntry = options ? ['error', options] : 'error';

  return linter.verify(
    code,
    [
      {
        files: ['**/*.ts'],
        languageOptions: {
          parser: tseslintParser
        },
        plugins: {
          'ai-guardrails': plugin as unknown as Record<string, unknown>
        },
        rules: {
          [`ai-guardrails/${ruleName}`]: ruleEntry
        }
      }
    ],
    { filename: 'example.ts' }
  );
};

interface ReadmeRuleRow {
  ruleName: string;
  docPath: string;
  defaultSeverity: string;
  type: string;
  suggestions: string;
}

const parseReadmeRulesTable = (readme: string): ReadmeRuleRow[] => {
  const sectionMatch = /^## Rules\s*\r?\n([\s\S]*?)(?=^## |(?![\s\S]))/mu.exec(readme);
  if (!sectionMatch) {
    throw new Error('Could not find "## Rules" section in README.md');
  }

  const rows: ReadmeRuleRow[] = [];
  for (const line of sectionMatch[1].split(/\r?\n/u)) {
    const rowMatch =
      /^\|\s*\[`([^`]+)`\]\(([^)]+)\)\s*\|\s*`([^`]+)`\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/u.exec(
        line
      );
    if (!rowMatch) {
      continue;
    }
    rows.push({
      ruleName: rowMatch[1].trim(),
      docPath: rowMatch[2].trim(),
      defaultSeverity: rowMatch[3].trim(),
      type: rowMatch[4].trim(),
      suggestions: rowMatch[5].trim()
    });
  }

  return rows;
};

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

const getRuleSchemaOptions = (ruleName: RuleName): string[] => {
  const rule = rules[ruleName];
  const schemaEntry = Array.isArray(rule.meta.schema) ? rule.meta.schema[0] : rule.meta.schema;
  return schemaEntry &&
    typeof schemaEntry === 'object' &&
    'properties' in schemaEntry &&
    schemaEntry.properties &&
    typeof schemaEntry.properties === 'object'
    ? Object.keys(schemaEntry.properties)
    : [];
};

const extractUsageCommands = (usage: string): string[] => {
  const lines = usage.split(/\r?\n/u);
  const commandsIdx = lines.findIndex((line) => line.trim() === 'Commands:');
  if (commandsIdx === -1) {
    throw new Error('Could not find "Commands:" section in formatUsage() output');
  }

  const commands: string[] = [];
  for (const line of lines.slice(commandsIdx + 1)) {
    const trimmed = line.trim();
    if (!trimmed) {
      break;
    }
    const commandName = trimmed.split(/\s{2,}/u)[0].trim();
    if (commandName) {
      commands.push(commandName);
    }
  }

  return Array.from(new Set(commands));
};

const extractUsageFlags = (usage: string): string[] => {
  const lines = usage.split(/\r?\n/u);
  const optionsIdx = lines.findIndex((line) => line.trim() === 'Options:');
  if (optionsIdx === -1) {
    throw new Error('Could not find "Options:" section in formatUsage() output');
  }

  const flags: string[] = [];
  for (const line of lines.slice(optionsIdx + 1)) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }
    const flagColumn = trimmed.split(/\s{2,}/u)[0];
    const matches = flagColumn.match(/(?:--[a-z0-9-]+|-[a-zA-Z])(?=\s|,|$)/gu);
    if (matches) {
      flags.push(...matches);
    }
  }

  return Array.from(new Set(flags));
};

const extractPeerDependencyMajors = (range: string): string[] => {
  const majors: string[] = [];
  const regex = /\b(\d+)\.\d+\.\d+/gu;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(range)) !== null) {
    majors.push(match[1]);
  }
  return Array.from(new Set(majors));
};

const extractMarkdownSection = (markdown: string, level: number, heading: string): string => {
  const hashes = '#'.repeat(level);
  const escapedHeading = escapeRegExp(heading);
  const sectionRegex = new RegExp(
    `^${hashes}\\s+${escapedHeading}\\s*\\r?\\n([\\s\\S]*?)(?=^#{1,${level}}\\s|(?![\\s\\S]))`,
    'mu'
  );
  const match = sectionRegex.exec(markdown);
  if (!match) {
    throw new Error(`Could not find "${hashes} ${heading}" section`);
  }
  return match[1];
};

const collectMarkdownFiles = (dir: string): string[] => {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectMarkdownFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      files.push(fullPath);
    }
  }

  return files.sort();
};

const parseRelativeMarkdownLinks = (markdown: string): string[] => {
  const nonCode = stripFencedCodeBlocks(markdown);
  const links: string[] = [];
  const linkRegex = /(?<!!)\[[^\]]+\]\(([^)\s]+)(?:\s+"[^"]*")?\)/gu;
  let match: RegExpExecArray | null;

  while ((match = linkRegex.exec(nonCode)) !== null) {
    const href = match[1];
    if (href.startsWith('http://') || href.startsWith('https://') || href.startsWith('mailto:')) {
      continue;
    }
    links.push(href);
  }

  return links;
};

interface AdrIndexRow {
  number: string;
  fileName: string;
  title: string;
  status: string;
}

const parseAdrIndexTable = (markdown: string): AdrIndexRow[] => {
  const sectionMatch = /^## Index\s*\r?\n([\s\S]*?)(?=^## |(?![\s\S]))/mu.exec(markdown);
  if (!sectionMatch) {
    throw new Error('Could not find "## Index" section in docs/decisions/README.md');
  }

  const rows: AdrIndexRow[] = [];
  for (const line of sectionMatch[1].split(/\r?\n/u)) {
    const rowMatch = /^\|\s*\[(\d{4})\]\(([^)]+)\)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/u.exec(
      line
    );
    if (!rowMatch) {
      continue;
    }
    rows.push({
      number: rowMatch[1].trim(),
      fileName: rowMatch[2].trim(),
      title: rowMatch[3].trim(),
      status: rowMatch[4].trim()
    });
  }

  return rows;
};

const extractAdrStatus = (markdown: string, fileName: string): string => {
  const sectionMatch = /^## Status\s*\r?\n([\s\S]*?)(?=^## |(?![\s\S]))/mu.exec(markdown);
  if (!sectionMatch) {
    throw new Error(`Could not find "## Status" section in ${fileName}`);
  }

  const firstLine = sectionMatch[1]
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .find((line) => line.length > 0);

  if (!firstLine) {
    throw new Error(`Empty "## Status" section in ${fileName}`);
  }

  return firstLine
    .replace(/\[([^\]]+)\]\([^)]+\)/gu, '$1')
    .replace(/\s*\([^)]*\)\s*$/u, '')
    .trim();
};

describe('documentation consistency', () => {
  const readmeContent = fs.readFileSync(README_PATH, 'utf8');
  const configurationDocContent = fs.readFileSync(CONFIGURATION_DOC_PATH, 'utf8');
  const troubleshootingDocContent = fs.readFileSync(TROUBLESHOOTING_DOC_PATH, 'utf8');
  const packageJson = JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, 'utf8')) as {
    peerDependencies?: { eslint?: string };
  };

  it('matches README.md rules table metadata against live rule exports and recommended config', () => {
    const rows = parseReadmeRulesTable(readmeContent);
    const documentedNames = rows.map((row) => row.ruleName).sort();
    expect(documentedNames).toEqual([...RULE_NAMES].sort());

    for (const row of rows) {
      const ruleName = row.ruleName as RuleName;
      const rule = rules[ruleName];

      expect(row.defaultSeverity).toBe(getRecommendedSeverity(ruleName));
      expect(row.type).toBe(rule.meta.type);
      expect(row.suggestions).toBe(rule.meta.hasSuggestions ? 'Yes' : 'No');
      expect(row.docPath).toBe(`docs/rules/${ruleName}.md`);
      expect(fs.existsSync(path.join(REPO_ROOT, row.docPath))).toBe(true);
    }
  });

  it('matches each docs/rules/*.md header metadata, meta.docs.url, and schema options against live rules', () => {
    for (const ruleName of RULE_NAMES) {
      const rule = rules[ruleName];
      const expectedUrl = `https://eslint-ai-guardrails.vercel.app/docs/${ruleName}`;
      expect(rule.meta.docs?.url).toBe(expectedUrl);

      const docPath = path.join(RULES_DOCS_DIR, `${ruleName}.md`);
      expect(fs.existsSync(docPath)).toBe(true);

      const docContent = fs.readFileSync(docPath, 'utf8');
      const headerMatch =
        /^>\s*\*\*Type\*\*:\s*`([^`]+)`\s*·\s*\*\*Default\*\*:\s*`([^`]+)`(?:.*)$/mu.exec(
          docContent
        );
      expect(headerMatch).not.toBeNull();
      expect(headerMatch?.[1]).toBe(rule.meta.type);
      expect(headerMatch?.[2]).toBe(getRecommendedSeverity(ruleName));

      if (rule.meta.hasSuggestions) {
        expect(headerMatch?.[0]).toContain('**Suggestions**: Yes');
      }

      const schemaProperties = getRuleSchemaOptions(ruleName);

      for (const optionName of schemaProperties) {
        const escapedOption = escapeRegExp(optionName);
        expect(docContent).toMatch(new RegExp(`^\\|\\s*\`${escapedOption}\`\\s*\\|`, 'mu'));
      }
    }
  });

  it('verifies documented Valid and Invalid code blocks for no-orphan-todos', () => {
    const docContent = fs.readFileSync(path.join(RULES_DOCS_DIR, 'no-orphan-todos.md'), 'utf8');
    const blocks = extractTsCodeBlocksBySubheading(docContent);

    const defaultValidBlocks = blocks.filter((b) => b.heading === '✅ Valid');
    const invalidBlocks = blocks.filter((b) => b.heading.startsWith('❌ Invalid'));

    expect(defaultValidBlocks.length).toBeGreaterThan(0);
    expect(invalidBlocks.length).toBeGreaterThan(0);

    for (const block of defaultValidBlocks) {
      const messages = lintRuleExample('no-orphan-todos', block.code);
      expect(messages).toEqual([]);
    }

    for (const block of invalidBlocks) {
      const messages = lintRuleExample('no-orphan-todos', block.code);
      const parseErrors = messages.filter((m) => m.fatal);
      expect(parseErrors).toEqual([]);
      expect(messages.some((m) => m.ruleId === 'ai-guardrails/no-orphan-todos')).toBe(true);
    }
  });

  it('verifies documented Valid and Invalid code blocks for no-ai-obvious-comments', () => {
    const docContent = fs.readFileSync(
      path.join(RULES_DOCS_DIR, 'no-ai-obvious-comments.md'),
      'utf8'
    );
    const blocks = extractTsCodeBlocksBySubheading(docContent);

    const validBlocks = blocks.filter((b) => b.heading.startsWith('✅ Valid'));
    const invalidBlocks = blocks.filter((b) => b.heading.startsWith('❌ Invalid'));

    expect(validBlocks.length).toBeGreaterThan(0);
    expect(invalidBlocks.length).toBeGreaterThan(0);

    for (const block of validBlocks) {
      const messages = lintRuleExample('no-ai-obvious-comments', block.code);
      expect(messages).toEqual([]);
    }

    for (const block of invalidBlocks) {
      const messages = lintRuleExample('no-ai-obvious-comments', block.code);
      const parseErrors = messages.filter((m) => m.fatal);
      expect(parseErrors).toEqual([]);
      expect(messages.some((m) => m.ruleId === 'ai-guardrails/no-ai-obvious-comments')).toBe(true);
    }
  });

  it('verifies documented Valid code blocks for max-file-lines and max-function-lines', () => {
    // Invalid examples in these two guides are abbreviated illustrative snippets
    // (e.g., "// ...hundreds more lines"), so only Valid blocks are executed.
    for (const ruleName of ['max-file-lines', 'max-function-lines'] as const) {
      const docContent = fs.readFileSync(path.join(RULES_DOCS_DIR, `${ruleName}.md`), 'utf8');
      const blocks = extractTsCodeBlocksBySubheading(docContent);
      const validBlocks = blocks.filter((b) => b.heading.startsWith('✅ Valid'));
      expect(validBlocks.length).toBeGreaterThan(0);

      for (const block of validBlocks) {
        const messages = lintRuleExample(ruleName, block.code);
        expect(messages).toEqual([]);
      }
    }
  });

  it('documents every CLI command and flag from formatUsage() in README.md and docs/configuration.md', () => {
    const usage = formatUsage();
    const commands = extractUsageCommands(usage);
    expect(commands.length).toBeGreaterThan(0);

    for (const command of commands) {
      const commandPattern = new RegExp(`ai-guardrails\\s+${escapeRegExp(command)}\\b`, 'u');
      expect(readmeContent).toMatch(commandPattern);
      expect(configurationDocContent).toMatch(commandPattern);
    }

    const flags = extractUsageFlags(usage);
    expect(flags.length).toBeGreaterThan(0);

    for (const flag of flags) {
      const flagPattern = new RegExp(`\`${escapeRegExp(flag)}(?:\\s+<[^>]+>)?\``, 'u');
      expect(readmeContent).toMatch(flagPattern);
      expect(configurationDocContent).toMatch(flagPattern);
    }
  });

  it('documents every peerDependencies.eslint major version in README.md badge, compatibility table, and docs/troubleshooting.md', () => {
    const eslintRange = packageJson.peerDependencies?.eslint ?? '';
    const majors = extractPeerDependencyMajors(eslintRange);
    expect(majors.length).toBeGreaterThan(0);

    const badgeMatch = /^\[!\[eslint\]\(([^)]+)\)\]/mu.exec(readmeContent);
    expect(badgeMatch).not.toBeNull();
    const decodedBadgeUrl = decodeURIComponent(badgeMatch?.[1] ?? '');

    const compatibilitySection = extractMarkdownSection(readmeContent, 2, 'Compatibility');
    const eslintRowMatch = /^\|\s*\*\*ESLint\*\*\s*\|([^|]+)\|/mu.exec(compatibilitySection);
    expect(eslintRowMatch).not.toBeNull();
    const eslintRowVersions = eslintRowMatch?.[1] ?? '';

    const peerDepSection = extractMarkdownSection(
      troubleshootingDocContent,
      2,
      'Peer dependency warnings during `npm install`'
    );

    for (const major of majors) {
      const versionWord = new RegExp(`\\bv${escapeRegExp(major)}\\b`, 'u');
      expect(decodedBadgeUrl).toMatch(versionWord);
      expect(eslintRowVersions).toContain(`v${major}.x`);
      expect(peerDepSection).toMatch(versionWord);
    }
  });

  it('documents every live rule schema option in docs/configuration.md under its rule heading', () => {
    for (const ruleName of RULE_NAMES) {
      const ruleSection = extractMarkdownSection(configurationDocContent, 3, `\`${ruleName}\``);
      const schemaProperties = getRuleSchemaOptions(ruleName);
      expect(schemaProperties.length).toBeGreaterThan(0);

      for (const optionName of schemaProperties) {
        const escapedOption = escapeRegExp(optionName);
        expect(ruleSection).toMatch(new RegExp(`^\\|\\s*\`${escapedOption}\`\\s*\\|`, 'mu'));
      }
    }
  });

  it('documents every VALID_AI_TOOLS identifier in README.md and docs/configuration.md', () => {
    expect(VALID_AI_TOOLS.length).toBeGreaterThan(0);

    for (const tool of VALID_AI_TOOLS) {
      const toolPattern = new RegExp(`\`${escapeRegExp(tool)}\``, 'u');
      expect(readmeContent).toMatch(toolPattern);
      expect(configurationDocContent).toMatch(toolPattern);
    }
  });

  it('resolves all relative links and heading anchors in README.md and docs/**/*.md', () => {
    const docsFiles = collectMarkdownFiles(DOCS_DIR);
    expect(docsFiles.length).toBeGreaterThan(0);
    const filesToCheck = [README_PATH, ...docsFiles];
    let totalLinksChecked = 0;

    for (const sourceFile of filesToCheck) {
      const content = fs.readFileSync(sourceFile, 'utf8');
      const links = parseRelativeMarkdownLinks(content);
      if (sourceFile === README_PATH || sourceFile === DECISIONS_README_PATH) {
        expect(links.length).toBeGreaterThan(0);
      }

      for (const href of links) {
        totalLinksChecked += 1;
        const [rawFilePart, fragment] = href.split('#');
        const targetPath = rawFilePart
          ? path.resolve(path.dirname(sourceFile), rawFilePart)
          : sourceFile;

        expect({
          sourceFile: path.relative(REPO_ROOT, sourceFile),
          href,
          exists: fs.existsSync(targetPath)
        }).toEqual({
          sourceFile: path.relative(REPO_ROOT, sourceFile),
          href,
          exists: true
        });

        if (fragment) {
          const targetContent = fs.readFileSync(targetPath, 'utf8');
          const slugs = extractHeadingSlugs(targetContent);
          expect({
            sourceFile: path.relative(REPO_ROOT, sourceFile),
            href,
            hasAnchor: slugs.has(fragment)
          }).toEqual({
            sourceFile: path.relative(REPO_ROOT, sourceFile),
            href,
            hasAnchor: true
          });
        }
      }
    }

    expect(totalLinksChecked).toBeGreaterThan(0);
  });

  it('indexes every numbered ADR file in docs/decisions/README.md with matching status', () => {
    const indexContent = fs.readFileSync(DECISIONS_README_PATH, 'utf8');
    const rows = parseAdrIndexTable(indexContent);
    const adrFiles = fs
      .readdirSync(DECISIONS_DIR)
      .filter((entry) => /^\d{4}-.*\.md$/u.test(entry))
      .sort();

    expect(rows.map((row) => row.fileName).sort()).toEqual(adrFiles);

    for (const row of rows) {
      expect(row.fileName.startsWith(`${row.number}-`)).toBe(true);
      const adrPath = path.join(DECISIONS_DIR, row.fileName);
      expect(fs.existsSync(adrPath)).toBe(true);

      if (row.fileName === '0000-template.md') {
        expect(row.status).toBe('Template');
        continue;
      }

      const adrContent = fs.readFileSync(adrPath, 'utf8');
      const fileStatus = extractAdrStatus(adrContent, row.fileName);
      expect(row.status).toBe(fileStatus);
    }
  });
});
