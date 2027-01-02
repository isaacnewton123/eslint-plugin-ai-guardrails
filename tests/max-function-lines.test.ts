import { performance } from 'node:perf_hooks';
import { Linter, Rule, RuleTester } from 'eslint';
import * as tsParser from '@typescript-eslint/parser';
import rule from '../src/rules/max-function-lines';

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tsParser
  }
});

ruleTester.run('max-function-lines', rule as unknown as Rule.RuleModule, {
  valid: [
    {
      code: `
        function shortFn() {
          const x = 1;
          return x;
        }
      `,
      options: [{ max: 4 }]
    },
    {
      code: `
        function skipComments() {
          // comment
          const x = 1;

          return x;
        }
      `,
      options: [{ max: 4, skipComments: true, skipBlankLines: true }]
    },
    // Edge case: arrow function expression body (no block)
    {
      code: `const fn = () => 42;`,
      options: [{ max: 1 }]
    },
    // Edge case: single-line function
    {
      code: `function single() { return 1; }`,
      options: [{ max: 1 }]
    },
    // Edge case: skipSingleLine option
    {
      code: `function single() { return 1; }`,
      options: [{ max: 1, skipSingleLine: true }]
    },
    // Edge case: nested function — inner is short
    {
      code: `
        function outer() {
          const inner = () => {
            return 1;
          };
          return inner;
        }
      `,
      options: [{ max: 6 }]
    },
    // Edge case: class method
    {
      code: `
        class Foo {
          bar() {
            return 1;
          }
        }
      `,
      options: [{ max: 3 }]
    },
    // Edge case: multi-line block comment containing blank lines is not double-counted
    {
      code: `
        function withBlockComment() {
          /*
           * header

           * footer
           */
          const x = 1;
          return x;
        }
      `,
      options: [{ max: 4, skipComments: true, skipBlankLines: true }]
    },
    // Edge case: single-line expression-body arrow with skipSingleLine
    {
      code: `const fn = () => 42;`,
      options: [{ max: 1, skipSingleLine: true }]
    },
    // Edge case: multi-line expression-body arrow within limit
    {
      code: `
        const makeObj = () => ({
          a: 1,
          b: 2
        });
      `,
      options: [{ max: 4 }]
    },
    // Edge case: multiple adjacent comments on one line with no code are skipped
    {
      code: `
        function withAdjacentComments() {
          /* a */ /* b */ // c
          const x = 1;
          return x;
        }
      `,
      options: [{ max: 4, skipComments: true, skipBlankLines: true }]
    },
    // Edge case: trailing inline comment on code line still counts toward line total
    {
      code: `
        function withTrailingComment() {
          const a = 1; // inline comment
          const b = 2; // another comment
          return a + b;
        }
      `,
      options: [{ max: 5, skipComments: true, skipBlankLines: true }]
    }
  ],
  invalid: [
    {
      code: `
        function longFn() {
          const a = 1;
          const b = 2;
          const c = 3;
          return a + b + c;
        }
      `,
      options: [{ max: 4 }],
      errors: [
        {
          messageId: 'tooManyFunctionLines',
          data: { name: 'longFn', actual: '6', max: '4' },
          line: 2,
          endLine: 2
        }
      ]
    },
    {
      code: `
        const obj = {
          compute() {
            const a = 1;
            const b = 2;
            return a + b;
          }
        };
      `,
      options: [{ max: 3 }],
      errors: [{ messageId: 'tooManyFunctionLines' }]
    },
    // Edge case: arrow function exceeds limit
    {
      code: `
        const fn = () => {
          const a = 1;
          const b = 2;
          const c = 3;
          return a + b + c;
        };
      `,
      options: [{ max: 4 }],
      errors: [{ messageId: 'tooManyFunctionLines' }]
    },
    // Edge case: function expression in variable
    {
      code: `
        const fn = function() {
          const a = 1;
          const b = 2;
          const c = 3;
          return a + b + c;
        };
      `,
      options: [{ max: 4 }],
      errors: [{ messageId: 'tooManyFunctionLines' }]
    },
    // Edge case: nested functions — both exceed
    {
      code: `
        function outer() {
          const a = 1;
          const b = 2;
          const inner = () => {
            const c = 1;
            const d = 2;
            const e = 3;
            return c + d + e;
          };
          const f = 3;
          return a + b + f + inner();
        }
      `,
      options: [{ max: 4 }],
      errors: [{ messageId: 'tooManyFunctionLines' }, { messageId: 'tooManyFunctionLines' }]
    },
    // Edge case: comments not skipped push over limit
    {
      code: `
        function fn() {
          // a comment
          // another comment
          const x = 1;
          return x;
        }
      `,
      options: [{ max: 4, skipComments: false, skipBlankLines: true }],
      errors: [{ messageId: 'tooManyFunctionLines' }]
    },
    // Edge case: both skipBlankLines and skipComments disabled
    {
      code: `
        function fn() {
          // comment

          const x = 1;
          return x;
        }
      `,
      options: [{ max: 4, skipComments: false, skipBlankLines: false }],
      errors: [{ messageId: 'tooManyFunctionLines', line: 2, endLine: 2 }]
    },
    // Multi-line function header reports header span only (up to opening brace)
    {
      code: `
        function multiLineHeader(
          a: number,
          b: number
        ) {
          const c = a + b;
          const d = c * 2;
          const e = d + 1;
          return e;
        }
      `,
      options: [{ max: 4 }],
      errors: [
        {
          messageId: 'tooManyFunctionLines',
          data: { name: 'multiLineHeader', actual: '6', max: '4' },
          line: 2,
          endLine: 5
        }
      ]
    },
    // Class field arrow function (PropertyDefinition) resolves declared field name
    {
      code: `
        class Handler {
          handleClick = () => {
            const a = 1;
            const b = 2;
            const c = 3;
            return a + b + c;
          };
          'literal-field' = () => {
            const a = 1;
            const b = 2;
            const c = 3;
            return a + b + c;
          };
          #privateField = () => {
            const a = 1;
            const b = 2;
            const c = 3;
            return a + b + c;
          };
        }
      `,
      options: [{ max: 4 }],
      errors: [
        {
          messageId: 'tooManyFunctionLines',
          data: { name: 'handleClick', actual: '6', max: '4' },
          line: 3,
          endLine: 3
        },
        {
          messageId: 'tooManyFunctionLines',
          data: { name: 'literal-field', actual: '6', max: '4' },
          line: 9,
          endLine: 9
        },
        {
          messageId: 'tooManyFunctionLines',
          data: { name: '#privateField', actual: '6', max: '4' },
          line: 15,
          endLine: 15
        }
      ]
    },
    // Code lines with trailing inline comments are counted even when skipComments is true
    {
      code: `
        function withTrailingComment() {
          const a = 1; // inline comment
          const b = 2; // another comment
          return a + b;
        }
      `,
      options: [{ max: 4, skipComments: true, skipBlankLines: true }],
      errors: [
        {
          messageId: 'tooManyFunctionLines',
          data: { name: 'withTrailingComment', actual: '5', max: '4' },
          line: 2,
          endLine: 2
        }
      ]
    },
    // Leading inline comments and multi-line block comment boundary lines with code are counted
    {
      code: `
        function withInlineBlockComments() {
          /* leading */ const a = 1;
          const b = 2; /* start
           * interior comment-only line
           */ const c = 3;
          return a + b + c;
        }
      `,
      options: [{ max: 5, skipComments: true, skipBlankLines: true }],
      errors: [
        {
          messageId: 'tooManyFunctionLines',
          data: { name: 'withInlineBlockComments', actual: '6', max: '5' },
          line: 2,
          endLine: 2
        }
      ]
    },
    // Multi-line expression-body arrow returning an object literal
    {
      code: `
        const buildConfig = () => ({
          host: 'localhost',
          port: 3000,
          debug: true,
          retries: 3
        });
      `,
      options: [{ max: 4 }],
      errors: [
        {
          messageId: 'tooManyFunctionLines',
          data: { name: 'buildConfig', actual: '6', max: '4' },
          line: 2,
          endLine: 2
        }
      ]
    },
    // Multi-line expression-body arrow returning JSX
    {
      code: `
        const Card = () => (
          <section>
            <h1>Title</h1>
            <p>Body</p>
            <footer>End</footer>
          </section>
        );
      `,
      languageOptions: {
        parserOptions: {
          ecmaFeatures: { jsx: true }
        }
      },
      options: [{ max: 4 }],
      errors: [
        {
          messageId: 'tooManyFunctionLines',
          data: { name: 'Card', actual: '5', max: '4' },
          line: 2,
          endLine: 2
        }
      ]
    },
    // Class field expression-body arrow resolves PropertyDefinition name
    {
      code: `
        class Widget {
          render = () => ({
            a: 1,
            b: 2,
            c: 3
          });
        }
      `,
      options: [{ max: 4 }],
      errors: [
        {
          messageId: 'tooManyFunctionLines',
          data: { name: 'render', actual: '5', max: '4' },
          line: 3,
          endLine: 3
        }
      ]
    },
    // Anonymous default-exported FunctionDeclaration reports "default"
    {
      code: `
        export default function () {
          const a = 1;
          const b = 2;
          const c = 3;
          return a + b + c;
        }
      `,
      options: [{ max: 4 }],
      errors: [
        {
          messageId: 'tooManyFunctionLines',
          data: { name: 'default', actual: '6', max: '4' },
          line: 2,
          endLine: 2
        }
      ]
    },
    // Anonymous default-exported ArrowFunctionExpression reports "default"
    {
      code: `
        export default () => ({
          a: 1,
          b: 2,
          c: 3
        });
      `,
      options: [{ max: 4 }],
      errors: [
        {
          messageId: 'tooManyFunctionLines',
          data: { name: 'default', actual: '5', max: '4' },
          line: 2,
          endLine: 2
        }
      ]
    },
    // Anonymous default-exported FunctionExpression reports "default"
    {
      code: `
        export default (function () {
          const a = 1;
          const b = 2;
          const c = 3;
          return a + b + c;
        });
      `,
      options: [{ max: 4 }],
      errors: [
        {
          messageId: 'tooManyFunctionLines',
          data: { name: 'default', actual: '6', max: '4' },
          line: 2,
          endLine: 2
        }
      ]
    },
    // Named default-exported FunctionDeclaration preserves its declared name
    {
      code: `
        export default function myHandler() {
          const a = 1;
          const b = 2;
          const c = 3;
          return a + b + c;
        }
      `,
      options: [{ max: 4 }],
      errors: [
        {
          messageId: 'tooManyFunctionLines',
          data: { name: 'myHandler', actual: '6', max: '4' },
          line: 2,
          endLine: 2
        }
      ]
    }
  ]
});

describe('max-function-lines performance and scaling', () => {
  it('lints 8000 functions with comments in linear time without quadratic slowdown', () => {
    const linter = new Linter({ configType: 'flat' });
    const config = {
      files: ['**/*.ts'],
      languageOptions: {
        parser: tsParser
      },
      plugins: {
        'ai-guardrails': {
          rules: {
            'max-function-lines': rule
          }
        }
      },
      rules: {
        'ai-guardrails/max-function-lines': [
          'warn',
          { max: 50, skipBlankLines: true, skipComments: true }
        ]
      }
    } as unknown as Linter.FlatConfig;

    const code = Array.from({ length: 8000 }, () => '() => {}; // c').join('\n') + '\n';

    const start = performance.now();
    const messages = linter.verify(code, [config], {
      filename: 'many-functions.ts'
    });
    const elapsedMs = performance.now() - start;

    expect(messages).toHaveLength(0);
    expect(elapsedMs).toBeLessThan(2000);
  });

  it('accurately reports long functions among hundreds of short functions', () => {
    const linter = new Linter({ configType: 'flat' });
    const config = {
      files: ['**/*.ts'],
      languageOptions: {
        parser: tsParser
      },
      plugins: {
        'ai-guardrails': {
          rules: {
            'max-function-lines': rule
          }
        }
      },
      rules: {
        'ai-guardrails/max-function-lines': [
          'warn',
          { max: 4, skipBlankLines: true, skipComments: true }
        ]
      }
    } as unknown as Linter.FlatConfig;

    const shortFns = Array.from({ length: 300 }, (_, i) => `function s${i}() {\n  return ${i};\n}`);
    const longFns = Array.from(
      { length: 20 },
      (_, i) =>
        `function l${i}() {\n  // note\n  const a = 1;\n  const b = 2;\n  const c = 3;\n  return a + b + c + ${i};\n}`
    );
    const code = [...shortFns, ...longFns].join('\n');

    const start = performance.now();
    const messages = linter.verify(code, [config], {
      filename: 'mixed-functions.ts'
    });
    const elapsedMs = performance.now() - start;

    expect(messages).toHaveLength(20);
    expect(elapsedMs).toBeLessThan(2000);
  });
});
