import { TSESLint } from '@typescript-eslint/utils';
import { getRuleDocUrl } from './utils/docs-url';
import { countEffectiveLines } from './utils/effective-lines';
import { getFirstLineLoc } from './utils/report-loc';
import { resolveSourceCode } from './utils/source-code';

type Options = [
  {
    max?: number;
    skipBlankLines?: boolean;
    skipComments?: boolean;
  }
];

type MessageIds = 'tooManyLines';

const defaultOptions = {
  max: 300,
  skipBlankLines: true,
  skipComments: false
};

const rule: TSESLint.RuleModule<MessageIds, Options> = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Prevent files from becoming too large (god files).',
      url: getRuleDocUrl('max-file-lines')
    },
    schema: [
      {
        type: 'object',
        properties: {
          max: { type: 'number', minimum: 1 },
          skipBlankLines: { type: 'boolean' },
          skipComments: { type: 'boolean' }
        },
        additionalProperties: false
      }
    ],
    messages: {
      tooManyLines:
        'File has {{actual}} lines, exceeds maximum of {{max}}. AI-generated code often bloats files. Please split this file into smaller modules.'
    }
  },
  defaultOptions: [defaultOptions],
  create(context) {
    const sourceCode = resolveSourceCode(context);
    const options = { ...defaultOptions, ...(context.options[0] ?? {}) };

    return {
      Program() {
        const actual = countEffectiveLines(
          sourceCode,
          options.skipBlankLines,
          options.skipComments
        );
        if (actual > options.max) {
          context.report({
            loc: getFirstLineLoc(sourceCode.lines),
            messageId: 'tooManyLines',
            data: {
              actual: String(actual),
              max: String(options.max)
            }
          });
        }
      }
    };
  }
};

/** ESLint rule limiting effective file length to prevent god files. */
export default rule;
