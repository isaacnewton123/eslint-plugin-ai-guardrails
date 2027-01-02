import { performance } from 'node:perf_hooks';
import { Linter } from 'eslint';
import { TSESLint } from '@typescript-eslint/utils';
import * as tsParser from '@typescript-eslint/parser';
import rule from '../src/rules/no-ai-obvious-comments';

const ruleTester = new TSESLint.RuleTester({
  parser: require.resolve('@typescript-eslint/parser')
});

const generateLines = (count: number, content: string = 'const x = 1;'): string => {
  return Array(count).fill(content).join('\n');
};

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
    }
  ],
  invalid: [
    {
      // Invalid density (< 50 lines, > 30%)
      code: `
        // 1
        // 2
        // 3
        const x = 1;
        // 4
        // 5
        const y = 2;
        const z = 3;
      `,
      errors: [{ messageId: 'densityLimit' }]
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
      errors: [
        { messageId: 'densityLimit' }
      ]
    },
    {
      // Invalid horizontal limit
      code: `
        // This is a very long comment that exceeds the eighty character limit horizontally causing an error to be reported.
        ${generateLines(20)}
      `,
      errors: [{ messageId: 'horizontalLimit' }]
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
      errors: [{ messageId: 'verticalLimitDocstring' }]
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
      errors: [{ messageId: 'verticalLimitInline' }]
    },
    {
      // Commented out code
      code: `
        // const x = 10;
        doSomethingCompletelyUnrelated();
        ${generateLines(20)}
      `,
      errors: [{ messageId: 'commentedOutCode' }]
    },
    {
      // Obvious comment (repeating code)
      code: `
        // Increment i
        i++;
        ${generateLines(20)}
      `,
      errors: [{ messageId: 'obviousComment', line: 2, endLine: 2 }]
    },
    {
      // Obvious comment via += 1 increment pattern
      code: `
        // Increase counter
        total += 1;
        ${generateLines(20)}
      `,
      errors: [{ messageId: 'obviousComment', line: 2, endLine: 2 }]
    },
    {
      // Comment exceeding 6 words WITH trigger word and overlapping token is flagged
      code: `
        // Set the default value for user during initial boot phase
        const user = 'guest';
        ${generateLines(20)}
      `,
      errors: [{ messageId: 'obviousComment', line: 2, endLine: 2 }]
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

describe('no-ai-obvious-comments performance regression', () => {
  it('completes in linear time on adversarial nested comments followed by a large statement', () => {
    const linter = new Linter({ configType: 'flat' });
    const config = {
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
        'ai-guardrails/no-ai-obvious-comments': 'warn'
      }
    } as unknown as Linter.FlatConfig;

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
