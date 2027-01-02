import { Rule, RuleTester } from 'eslint';
import * as parser from '@typescript-eslint/parser';
import rule from '../src/rules/max-file-lines';

const ruleTester = new RuleTester({
  languageOptions: {
    parser
  }
});

ruleTester.run('max-file-lines', rule as unknown as Rule.RuleModule, {
  valid: [
    {
      code: ['const a = 1;', 'const b = 2;', 'const c = 3;'].join('\n'),
      options: [{ max: 3 }]
    },
    {
      code: ['const a = 1;', '', '// comment', 'const b = 2;'].join('\n'),
      options: [{ max: 2, skipBlankLines: true, skipComments: true }]
    },
    // Edge case: empty file
    {
      code: '',
      options: [{ max: 1 }]
    },
    // Edge case: file with only comments
    {
      code: ['// comment 1', '// comment 2', '// comment 3'].join('\n'),
      options: [{ max: 1, skipComments: true }]
    },
    // Edge case: file with only blank lines
    {
      code: ['', '', '', ''].join('\n'),
      options: [{ max: 1, skipBlankLines: true }]
    },
    // Edge case: exactly at the limit
    {
      code: ['const a = 1;', 'const b = 2;', 'const c = 3;'].join('\n'),
      options: [{ max: 3, skipBlankLines: false, skipComments: false }]
    },
    // Edge case: multi-line block comment (skipped)
    {
      code: ['/* comment', ' * continued', ' */', 'const a = 1;'].join('\n'),
      options: [{ max: 1, skipComments: true }]
    },
    // Edge case: multiple adjacent comments on one line with no code (skipped)
    {
      code: ['/* a */ /* b */ // c', 'const a = 1;'].join('\n'),
      options: [{ max: 1, skipComments: true }]
    }
  ],
  invalid: [
    {
      code: ['const a = 1;', 'const b = 2;', 'const c = 3;', 'const d = 4;'].join('\n'),
      options: [{ max: 3 }],
      errors: [{ messageId: 'tooManyLines', line: 1, column: 1, endLine: 1, endColumn: 13 }]
    },
    {
      code: ['const a = 1;', '', 'const b = 2;'].join('\n'),
      options: [{ max: 2, skipBlankLines: false }],
      errors: [{ messageId: 'tooManyLines' }]
    },
    // Edge case: blank lines not skipped push over limit
    {
      code: ['const a = 1;', '', '', 'const b = 2;'].join('\n'),
      options: [{ max: 3, skipBlankLines: false }],
      errors: [{ messageId: 'tooManyLines' }]
    },
    // Edge case: comments not skipped push over limit
    {
      code: ['const a = 1;', '// comment', 'const b = 2;'].join('\n'),
      options: [{ max: 2, skipComments: false, skipBlankLines: true }],
      errors: [{ messageId: 'tooManyLines' }]
    },
    // Edge case: one over the limit
    {
      code: ['const a = 1;', 'const b = 2;'].join('\n'),
      options: [{ max: 1 }],
      errors: [{ messageId: 'tooManyLines' }]
    },
    // Edge case: trailing and leading inline comments on code lines are still counted
    {
      code: [
        'const a = 1; // trailing',
        '/* leading */ const b = 2;',
        'const c = 3; /* start',
        ' * interior comment',
        ' */ const d = 4;'
      ].join('\n'),
      options: [{ max: 3, skipComments: true }],
      errors: [{ messageId: 'tooManyLines', data: { actual: '4', max: '3' } }]
    }
  ]
});
