import { TSESLint, TSESTree } from '@typescript-eslint/utils';
import { getRuleDocUrl } from './utils/docs-url';
import { createEffectiveLineCounter, type EffectiveLineCounter } from './utils/effective-lines';
import { getFunctionName, isIgnoredCallback } from './utils/function-name';
import { getFunctionHeaderLoc } from './utils/report-loc';
import { resolveSourceCode } from './utils/source-code';

type Options = [
  {
    max?: number;
    skipBlankLines?: boolean;
    skipComments?: boolean;
    skipSingleLine?: boolean;
    ignoreCallbacks?: string[];
  }
];

type MessageIds = 'tooManyFunctionLines';

const defaultOptions = {
  max: 50,
  skipBlankLines: true,
  skipComments: true,
  skipSingleLine: false,
  ignoreCallbacks: ['describe', 'suite', 'context'] as string[]
};

const rule: TSESLint.RuleModule<MessageIds, Options> = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Limit function and method length to avoid god functions.',
      url: getRuleDocUrl('max-function-lines')
    },
    schema: [
      {
        type: 'object',
        properties: {
          max: { type: 'number', minimum: 1 },
          skipBlankLines: { type: 'boolean' },
          skipComments: { type: 'boolean' },
          skipSingleLine: { type: 'boolean' },
          ignoreCallbacks: {
            type: 'array',
            items: { type: 'string', minLength: 1 }
          }
        },
        additionalProperties: false
      }
    ],
    messages: {
      tooManyFunctionLines:
        "Function '{{name}}' is {{actual}} lines, exceeds maximum of {{max}}. AI often creates long functions; break it down into smaller helpers."
    }
  },
  defaultOptions: [defaultOptions],
  create(context) {
    const sourceCode = resolveSourceCode(context);
    const options = { ...defaultOptions, ...(context.options[0] ?? {}) };
    const ignoredCallees = new Set(options.ignoreCallbacks);
    let lineCounter: EffectiveLineCounter | null = null;

    const checkFunction = (
      node:
        | TSESTree.FunctionDeclaration
        | TSESTree.FunctionExpression
        | TSESTree.ArrowFunctionExpression
    ): void => {
      if (!node.body.loc || isIgnoredCallback(node, ignoredCallees)) {
        return;
      }

      const startLine = node.body.loc.start.line;
      const endLine = node.body.loc.end.line;
      const rawLineCount = endLine - startLine + 1;
      if (options.skipSingleLine && rawLineCount <= 1) {
        return;
      }

      if (rawLineCount <= options.max) {
        return;
      }

      const actual =
        !options.skipBlankLines && !options.skipComments
          ? rawLineCount
          : (lineCounter ??= createEffectiveLineCounter(
              sourceCode,
              options.skipBlankLines,
              options.skipComments
            ))(startLine, endLine);

      if (actual > options.max) {
        context.report({
          loc: getFunctionHeaderLoc(node, sourceCode),
          messageId: 'tooManyFunctionLines',
          data: {
            name: getFunctionName(node),
            actual: String(actual),
            max: String(options.max)
          }
        });
      }
    };

    return {
      FunctionDeclaration: checkFunction,
      FunctionExpression: checkFunction,
      ArrowFunctionExpression: checkFunction
    };
  }
};

/** ESLint rule limiting effective body length to prevent oversized helpers. */
export default rule;
