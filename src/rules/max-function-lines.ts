import { TSESLint, TSESTree } from '@typescript-eslint/utils';
import { getRuleDocUrl } from './utils/docs-url';
import { createEffectiveLineCounter, type EffectiveLineCounter } from './utils/effective-lines';
import { getFunctionHeaderLoc } from './utils/report-loc';
import { resolveSourceCode } from './utils/source-code';

type Options = [
  {
    max?: number;
    skipBlankLines?: boolean;
    skipComments?: boolean;
    skipSingleLine?: boolean;
  }
];

type MessageIds = 'tooManyFunctionLines';

const defaultOptions = {
  max: 50,
  skipBlankLines: true,
  skipComments: true,
  skipSingleLine: false
};

const getFunctionName = (node: TSESTree.Node): string => {
  if (node.type === 'FunctionDeclaration' && node.id) {
    return node.id.name;
  }

  if (
    node.parent?.type === 'ExportDefaultDeclaration' &&
    (node.type === 'FunctionDeclaration' ||
      node.type === 'FunctionExpression' ||
      node.type === 'ArrowFunctionExpression')
  ) {
    return 'default';
  }

  if (
    (node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') &&
    node.parent
  ) {
    if (node.parent.type === 'VariableDeclarator' && node.parent.id.type === 'Identifier') {
      return node.parent.id.name;
    }
    if (node.parent.type === 'AssignmentExpression' && node.parent.left.type === 'Identifier') {
      return node.parent.left.name;
    }
    if (node.parent.type === 'Property' && node.parent.key.type === 'Identifier') {
      return node.parent.key.name;
    }
    if (node.parent.type === 'MethodDefinition' || node.parent.type === 'PropertyDefinition') {
      if (node.parent.key.type === 'Identifier') {
        return node.parent.key.name;
      }
      if (node.parent.key.type === 'PrivateIdentifier') {
        return `#${node.parent.key.name}`;
      }
      if (node.parent.key.type === 'Literal') {
        return String(node.parent.key.value);
      }
    }
  }

  return '<anonymous>';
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
          skipSingleLine: { type: 'boolean' }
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
    let lineCounter: EffectiveLineCounter | null = null;

    const checkFunction = (
      node:
        | TSESTree.FunctionDeclaration
        | TSESTree.FunctionExpression
        | TSESTree.ArrowFunctionExpression
    ): void => {
      if (!node.body.loc) {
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
