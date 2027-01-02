import { performance } from 'node:perf_hooks';
import { Linter } from 'eslint';
import { TSESLint } from '@typescript-eslint/utils';
import * as tsParser from '@typescript-eslint/parser';
import rule from '../src/rules/no-ai-obvious-comments';

const ruleTester = new TSESLint.RuleTester({
  languageOptions: {
    parser: tsParser
  }
});

const generateLines = (count: number, content: string = 'const x = 1;'): string => {
  return Array(count).fill(content).join('\n');
};

const createFlatConfig = (ruleConfig: Linter.RuleEntry): Linter.FlatConfig =>
  ({
    files: ['**/*.ts'],
    languageOptions: {
      parser: tsParser
    },
    plugins: {
      'ai-guardrails': {
        rules: {
          'no-ai-obvious-comments': rule
        }
      }
    },
    rules: {
      'ai-guardrails/no-ai-obvious-comments': ruleConfig
    }
  }) as unknown as Linter.FlatConfig;

ruleTester.run('no-ai-obvious-comments', rule, {
  valid: [
    {
      // Valid density (< 50 lines, <= 30%)
      code: `
        // 1
        // 2
        // 3
        function test() {}
        ${generateLines(10)}
      `
    },
    {
      // Valid density (>= 50 lines, <= 20%)
      code: `
        // 1
        // 2
        // 3
        function test() {}
        // 4
        // 5
        // 6
        function test2() {}
        // 7
        // 8
        // 9
        function test3() {}
        // 10
        ${generateLines(50)}
      `
    },
    {
      // Valid horizontal limit
      code: `
        // This is a short comment
        ${generateLines(10)}
      `
    },
    {
      // Valid vertical docstring (<= 10 lines)
      code: `
        // 1
        // 2
        // 3
        // 4
        // 5
        // 6
        // 7
        // 8
        // 9
        // 10
        function test() {}
        ${generateLines(50)}
      `
    },
    {
      // Valid vertical inline (<= 3 lines)
      code: `
        function test() {
          // 1
          // 2
          // 3
          const a = 1;
        }
        ${generateLines(50)}
      `
    },
    {
      // Valid non-obvious comment
      code: `
        // We need to fetch user data before parsing
        const result = getUser();
        ${generateLines(10)}
      `
    },
    {
      // Comments inside a top-level function are not paired with a subsequent top-level statement
      code: `
        function f() {
          // counter
          doSomething();
        }
        const counter = 1;
        ${generateLines(20)}
      `
    },
    {
      // Comment exceeding 6 words without trigger words is not flagged even with identifier overlap
      code: `
        // This explanation describes why retries must wait for user backoff
        const user = getBackoff();
        ${generateLines(20)}
      `
    },
    {
      // Default ignoreUrls: true skips long URL comment lines
      code: `
        // See https://github.com/isaacnewton123/eslint-plugin-ai-guardrails/blob/main/docs/rules/no-ai-obvious-comments.md
        ${generateLines(20)}
      `
    },
    {
      // Custom maxLineLength allows wider comments
      code: `
        // This comment is 95 characters long and passes when maxLineLength is set to 100 chars.
        ${generateLines(20)}
      `,
      options: [{ maxLineLength: 100 }]
    },
    {
      // Custom ignorePattern skips matching long lines
      code: `
        // @doc-link: this very long comment line exceeds eighty characters but matches ignorePattern cleanly.
        ${generateLines(20)}
      `,
      options: [{ ignorePattern: '@doc-link:' }]
    },
    {
      // Custom density thresholds allow higher density in small files
      code: `
        // 1
        // 2
        // 3
        const x = 1;
        // 4
        // 5
        const y = 2;
      `,
      options: [{ maxSmallFileDensity: 80, smallFileLineThreshold: 20 }]
    },
    {
      // Custom maxDocstringLines and maxInlineLines
      code: `
        function test() {
          // 1
          // 2
          // 3
          // 4
          // 5
          const a = 1;
        }
        ${generateLines(50)}
      `,
      options: [{ maxInlineLines: 5 }]
    },
    {
      // Plain English prose is not flagged as commented-out code
      code: `
        // Handles the type of error returned by the gateway
        // Maps input => output using the class name registry
        // Wait until the function call completes before retrying
        // Let users retry and export results or import settings
        const ok = true;
        ${generateLines(20)}
      `,
      options: [{ maxInlineLines: 4 }]
    },
    {
      // Directives are exempt from commented-out code detection
      code: `
        // eslint-disable-next-line -- const x = 1;
        // @ts-expect-error const x = 1;
        const x = 1;
        ${generateLines(20)}
      `
    },
    {
      // Expanded docstrings (4-10 lines) on classes, methods, interfaces, type aliases, enums, and JSDoc
      code: `
        /**
         * Line 1
         * Line 2
         * Line 3
         * Line 4
         */
        export class OrderService {
          /**
           * Method line 1
           * Method line 2
           * Method line 3
           * Method line 4
           */
          process() {
            return 1;
          }
        }
        // Line 1
        // Line 2
        // Line 3
        // Line 4
        export interface OrderConfig {
          id: string;
        }
        // Line 1
        // Line 2
        // Line 3
        // Line 4
        export type OrderId = string;
        // Line 1
        // Line 2
        // Line 3
        // Line 4
        export enum OrderStatus {
          Pending
        }
        ${generateLines(120)}
      `
    },
    {
      // Short explanatory "Why" comments (<= 6 words) with single-token overlap are not flagged
      code: `
        // Retry on flaky 503 responses
        export function retry() {
          return true;
        }
        // Cache result for performance
        const result = retry();
        ${generateLines(20)}
      `
    },
    {
      // Tracked TODO/FIXME/HACK lines exceeding 80 chars are exempt from horizontalLimit
      code: `
        // TODO(ENG-412): remove this compatibility shim once the upstream API migration finishes completely
        // FIXME #123: handle intermittent timeout from the legacy payment provider endpoint in production
        // HACK(2027-08-01): temporary workaround for Safari flexbox rounding until browser patch ships
        const ok = true;
        ${generateLines(20)}
      `
    },
    {
      // Per-check toggles suppress only disabled checks
      code: `
        // const x = 10;
        // Increment i
        i++;
        // This is a very long comment that exceeds the eighty character limit horizontally without a URL.
        const a = 1;
      `,
      options: [
        {
          checkDensity: false,
          checkLineLength: false,
          checkVerticalLimits: false,
          checkCommentedOutCode: false,
          checkObviousComments: false
        }
      ]
    }
  ],
  invalid: [
    {
      // Invalid density (< 50 lines, > 30%) reports on line 1 only
      code: `// 1
// 2
// 3
const x = 1;
// 4
// 5
const y = 2;
const z = 3;`,
      errors: [{ messageId: 'densityLimit', line: 1, endLine: 1 }]
    },
    {
      // Invalid density (>= 50 lines, > 20%)
      code: `
        // 1
        // 2
        // 3
        const x = 1;
        // 4
        // 5
        // 6
        const y = 1;
        // 7
        // 8
        // 9
        const z = 1;
        // 10
        // 11
        // 12
        const a = 1;
        // 13
        // 14
        // 15
        const b = 1;
        ${generateLines(40)}
      `,
      errors: [{ messageId: 'densityLimit' }]
    },
    {
      // Invalid horizontal limit
      code: `
        // This is a very long comment that exceeds the eighty character limit horizontally causing an error to be reported.
        ${generateLines(20)}
      `,
      errors: [{ messageId: 'horizontalLimit', data: { max: '80' } }]
    },
    {
      // ignoreUrls: false enforces width on comment lines containing URLs
      code: `
        // See https://github.com/isaacnewton123/eslint-plugin-ai-guardrails/blob/main/docs/rules/no-ai-obvious-comments.md
        ${generateLines(20)}
      `,
      options: [{ ignoreUrls: false }],
      errors: [{ messageId: 'horizontalLimit', data: { max: '80' } }]
    },
    {
      // Custom maxLineLength reports custom threshold
      code: `
        // This comment is over fifty characters long in total.
        ${generateLines(20)}
      `,
      options: [{ maxLineLength: 50 }],
      errors: [{ messageId: 'horizontalLimit', data: { max: '50' } }]
    },
    {
      // Invalid vertical docstring (> 10 lines)
      code: `
        // 1
        // 2
        // 3
        // 4
        // 5
        // 6
        // 7
        // 8
        // 9
        // 10
        // 11
        function test() {}
        ${generateLines(60)}
      `,
      errors: [{ messageId: 'verticalLimitDocstring', data: { lines: '11', max: '10' } }]
    },
    {
      // Custom maxDocstringLines reports configured max
      code: `
        // 1
        // 2
        // 3
        // 4
        function test() {}
        ${generateLines(30)}
      `,
      options: [{ maxDocstringLines: 3 }],
      errors: [{ messageId: 'verticalLimitDocstring', data: { lines: '4', max: '3' } }]
    },
    {
      // Invalid vertical inline (> 3 lines)
      code: `
        function test() {
          // 1
          // 2
          // 3
          // 4
          const a = 1;
        }
        ${generateLines(50)}
      `,
      errors: [{ messageId: 'verticalLimitInline', data: { lines: '4', max: '3' } }]
    },
    {
      // Commented out code (standalone line) with removal suggestion
      code: `
        // const x = 10;
        doSomethingCompletelyUnrelated();
        ${generateLines(20)}
      `,
      errors: [
        {
          messageId: 'commentedOutCode',
          suggestions: [
            {
              messageId: 'removeCommentedOutCode',
              output: `
        doSomethingCompletelyUnrelated();
        ${generateLines(20)}
      `
            }
          ]
        }
      ]
    },
    {
      // Commented out code (trailing inline) strips only comment and preceding spaces
      code: `const x = 1; // const y = 2;\n${generateLines(20)}`,
      errors: [
        {
          messageId: 'commentedOutCode',
          suggestions: [
            {
              messageId: 'removeCommentedOutCode',
              output: `const x = 1;\n${generateLines(20)}`
            }
          ]
        }
      ]
    },
    {
      // Commented out code (block comment inline)
      code: `const x = /* const y = 2; */ 1;\n${generateLines(20)}`,
      errors: [
        {
          messageId: 'commentedOutCode',
          suggestions: [
            {
              messageId: 'removeCommentedOutCode',
              output: `const x = 1;\n${generateLines(20)}`
            }
          ]
        }
      ]
    },
    {
      // Obvious comment (repeating code) with removal suggestion
      code: `
        // Increment i
        i++;
        ${generateLines(20)}
      `,
      errors: [
        {
          messageId: 'obviousComment',
          line: 2,
          endLine: 2,
          suggestions: [
            {
              messageId: 'removeObviousComment',
              output: `
        i++;
        ${generateLines(20)}
      `
            }
          ]
        }
      ]
    },
    {
      // Obvious comment (multi-line block) removes full block cleanly
      code: `
        // Increment
        // counter
        total += 1;
        ${generateLines(20)}
      `,
      errors: [
        {
          messageId: 'obviousComment',
          line: 2,
          endLine: 3,
          suggestions: [
            {
              messageId: 'removeObviousComment',
              output: `
        total += 1;
        ${generateLines(20)}
      `
            }
          ]
        }
      ]
    },
    {
      // Obvious comment via += 1 increment pattern
      code: `
        // Increase counter
        total += 1;
        ${generateLines(20)}
      `,
      errors: [
        {
          messageId: 'obviousComment',
          line: 2,
          endLine: 2,
          suggestions: [
            {
              messageId: 'removeObviousComment',
              output: `
        total += 1;
        ${generateLines(20)}
      `
            }
          ]
        }
      ]
    },
    {
      // Comment exceeding 6 words WITH trigger word and overlapping token is flagged
      code: `
        // Set the default value for user during initial boot phase
        const user = 'guest';
        ${generateLines(20)}
      `,
      errors: [
        {
          messageId: 'obviousComment',
          line: 2,
          endLine: 2,
          suggestions: [
            {
              messageId: 'removeObviousComment',
              output: `
        const user = 'guest';
        ${generateLines(20)}
      `
            }
          ]
        }
      ]
    },
    {
      // Disabling checkLineLength still runs checkCommentedOutCode
      code: `
        // const oldValue = 1234567890123456789012345678901234567890123456789012345678901234567890;
        doSomethingCompletelyUnrelated();
        ${generateLines(20)}
      `,
      options: [{ checkLineLength: false }],
      errors: [
        {
          messageId: 'commentedOutCode',
          suggestions: [
            {
              messageId: 'removeCommentedOutCode',
              output: `
        doSomethingCompletelyUnrelated();
        ${generateLines(20)}
      `
            }
          ]
        }
      ]
    },
    {
      // Inline comment inside a function followed by another top-level function is NOT a docstring
      code: `
        function first() {
          // 1
          // 2
          // 3
          // 4
          const a = 1;
        }
        function second() {}
        ${generateLines(50)}
      `,
      errors: [{ messageId: 'verticalLimitInline', line: 3, endLine: 6 }]
    },
    {
      // High-overlap short restatement comment is still flagged as obviousComment
      code: `
        // user guest
        const user = 'guest';
        ${generateLines(20)}
      `,
      errors: [
        {
          messageId: 'obviousComment',
          line: 2,
          endLine: 2,
          suggestions: [
            {
              messageId: 'removeObviousComment',
              output: `
        const user = 'guest';
        ${generateLines(20)}
      `
            }
          ]
        }
      ]
    },
    {
      // Multi-block input exercising both in-loop flush and post-loop flush with exact line spans
      code: `
        // 1
        // 2
        // 3
        // 4
        const a = 1;
        // 5
        // 6
        // 7
        // 8
        ${generateLines(50)}
      `,
      errors: [
        { messageId: 'verticalLimitInline', line: 2, endLine: 5 },
        { messageId: 'verticalLimitInline', line: 7, endLine: 10 }
      ]
    }
  ]
});

describe('no-ai-obvious-comments validation and non-destructive fix behavior', () => {
  it('rejects unknown option keys and out-of-range numeric values via JSON Schema', () => {
    const linter = new Linter({ configType: 'flat' });

    expect(() =>
      linter.verify(
        '// ok\nconst x = 1;',
        [createFlatConfig(['warn', { unknownKey: true }])],
        { filename: 'sample.ts' }
      )
    ).toThrow(/unknownKey|additional properties/i);

    expect(() =>
      linter.verify(
        '// ok\nconst x = 1;',
        [createFlatConfig(['warn', { maxDensity: 150 }])],
        { filename: 'sample.ts' }
      )
    ).toThrow(/maxDensity|100/i);
  });

  it('throws a clear error when ignorePattern is an invalid regular expression', () => {
    const linter = new Linter({ configType: 'flat' });

    expect(() =>
      linter.verify(
        '// ok\nconst x = 1;',
        [createFlatConfig(['warn', { ignorePattern: '[unclosed' }])],
        { filename: 'sample.ts' }
      )
    ).toThrow(/Invalid ignorePattern/i);
  });

  it('flags genuine commented-out code declarations and expressions without flagging prose', () => {
    const linter = new Linter({ configType: 'flat' });
    const code = [
      '// function oldHandler(req) {',
      '// class LegacyService {',
      '// interface OldConfig {',
      '// type LegacyId = string;',
      "// import { foo } from './bar';",
      '// export const legacy = true;',
      '// (x) => { return x; }',
      '// if (a === b) {',
      'const ok = true;',
      generateLines(40)
    ].join('\n');

    const messages = linter.verify(
      code,
      [createFlatConfig(['warn', { checkVerticalLimits: false }])],
      { filename: 'sample.ts' }
    );
    const codeErrors = messages.filter((m) => m.messageId === 'commentedOutCode');
    expect(codeErrors).toHaveLength(8);
  });

  it('does not auto-modify files during eslint --fix (verifyAndFix)', () => {
    const linter = new Linter({ configType: 'flat' });
    const code = `// const dead = 1;\n// Increment i\ni++;\n${generateLines(20)}`;
    const result = linter.verifyAndFix(code, [createFlatConfig('warn')], {
      filename: 'sample.ts'
    });

    expect(result.fixed).toBe(false);
    expect(result.output).toBe(code);
    expect(result.messages.some((m) => m.suggestions && m.suggestions.length > 0)).toBe(true);
  });
});

describe('no-ai-obvious-comments performance regression', () => {
  it('completes in linear time on adversarial nested comments followed by a large statement', () => {
    const linter = new Linter({ configType: 'flat' });
    const config = createFlatConfig('warn');

    const k = 2000;
    const m = 10000;
    const body = Array.from({ length: k }, () => '// c\nx;').join('\n');
    const items = Array.from({ length: m }, () => 'a').join(', ');
    const code = `function f() {\n${body}\n}\nconst data = [${items}];\n`;

    const start = performance.now();
    const messages = linter.verify(code, [config], { filename: 'adversarial.ts' });
    const elapsedMs = performance.now() - start;

    expect(messages.every((msg) => msg.messageId !== 'obviousComment')).toBe(true);
    expect(elapsedMs).toBeLessThan(1000);
  });
});
