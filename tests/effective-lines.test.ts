import type { TSESLint, TSESTree } from '@typescript-eslint/utils';
import {
  countEffectiveLines,
  createEffectiveLineCounter
} from '../src/rules/utils/effective-lines';

const createMockSourceCode = (
  text: string,
  comments: Array<
    | { startLine: number; endLine: number; startColumn?: number; endColumn?: number }
    | { loc?: undefined }
  > = [],
  includeLinesProperty = true,
  tokens?: Array<{ startLine: number; endLine: number } | { loc?: undefined }>
): TSESLint.SourceCode => {
  const splitLines = text.split(/\r?\n/u);
  const astComments = comments.map((comment) => {
    if ('startLine' in comment) {
      return {
        loc: {
          start: { line: comment.startLine, column: comment.startColumn ?? 0 },
          end: {
            line: comment.endLine,
            column: comment.endColumn ?? splitLines[comment.endLine - 1]?.length ?? 0
          }
        }
      } as TSESTree.Comment;
    }
    return {} as TSESTree.Comment;
  });

  const astTokens = tokens?.map((token) => {
    if ('startLine' in token) {
      return {
        loc: {
          start: { line: token.startLine, column: 0 },
          end: { line: token.endLine, column: 0 }
        }
      } as TSESTree.Token;
    }
    return {} as TSESTree.Token;
  });

  return {
    ...(includeLinesProperty ? { lines: splitLines } : {}),
    ...(astTokens ? { ast: { tokens: astTokens } } : {}),
    getText: () => text,
    getAllComments: () => astComments
  } as unknown as TSESLint.SourceCode;
};

describe('effective-lines utility', () => {
  it('handles empty files with skipBlankLines enabled and disabled', () => {
    const sourceCode = createMockSourceCode('');

    expect(countEffectiveLines(sourceCode, true, true)).toBe(0);
    expect(countEffectiveLines(sourceCode, false, true)).toBe(1);
    expect(countEffectiveLines(sourceCode, false, false)).toBe(1);
  });

  it('handles CRLF line endings identically to LF', () => {
    const crlf = createMockSourceCode('const a = 1;\r\n\r\n// comment\r\nconst b = 2;', [
      { startLine: 3, endLine: 3 }
    ]);

    expect(countEffectiveLines(crlf, true, true)).toBe(2);
    expect(countEffectiveLines(crlf, false, true)).toBe(3);
    expect(countEffectiveLines(crlf, true, false)).toBe(3);
    expect(countEffectiveLines(crlf, false, false)).toBe(4);
  });

  it('does not double-count blank lines inside multi-line block comments', () => {
    const code = ['const a = 1;', '/*', '', ' * note', ' */', 'const b = 2;'].join('\n');
    const sourceCode = createMockSourceCode(code, [{ startLine: 2, endLine: 5 }]);

    expect(countEffectiveLines(sourceCode, true, true)).toBe(2);
    expect(countEffectiveLines(sourceCode, false, true)).toBe(2);
  });

  it('supports bounded slices, clamping, and inverted ranges while counting inline-comment lines', () => {
    const code = [
      '/* header',
      ' * line 2',
      ' */',
      'const a = 1;',
      '',
      'const b = 2; // inline',
      'const c = 3;'
    ].join('\n');
    const sourceCode = createMockSourceCode(code, [
      { startLine: 1, endLine: 3 },
      { startLine: 6, endLine: 6, startColumn: 13 },
      { loc: undefined }
    ]);
    const counter = createEffectiveLineCounter(sourceCode, true, true);

    expect(counter(2, 6)).toBe(2);
    expect(counter(4, 7)).toBe(3);
    expect(counter(0, 100)).toBe(3);
    expect(counter(5, 3)).toBe(0);
    expect(counter(10, 12)).toBe(0);
  });

  it('counts code lines with leading, trailing, and boundary block comments while skipping comment-only lines', () => {
    const code = [
      '/* a */ /* b */ // c',
      '/* leading */ const a = 1;',
      'const b = 2; /* start',
      ' * interior comment',
      ' */ const c = 3;',
      'const d = 4; // trailing'
    ].join('\n');
    const comments = [
      { startLine: 1, endLine: 1, startColumn: 0, endColumn: 7 },
      { startLine: 1, endLine: 1, startColumn: 8, endColumn: 15 },
      { startLine: 1, endLine: 1, startColumn: 16, endColumn: 20 },
      { startLine: 2, endLine: 2, startColumn: 0, endColumn: 13 },
      { startLine: 3, endLine: 5, startColumn: 13, endColumn: 3 },
      { startLine: 6, endLine: 6, startColumn: 13, endColumn: 24 }
    ];

    // Span fallback path (no ast.tokens)
    const spanSourceCode = createMockSourceCode(code, comments);
    expect(countEffectiveLines(spanSourceCode, true, true)).toBe(4);

    // Token-based path (with ast.tokens)
    const tokenSourceCode = createMockSourceCode(code, comments, true, [
      { startLine: 2, endLine: 2 },
      { startLine: 3, endLine: 3 },
      { startLine: 5, endLine: 5 },
      { startLine: 6, endLine: 6 },
      { loc: undefined }
    ]);
    expect(countEffectiveLines(tokenSourceCode, true, true)).toBe(4);
  });

  it('falls back to getText().split when sourceCode.lines is absent', () => {
    const sourceCode = createMockSourceCode('const a = 1;\n\nconst b = 2;', [], false);
    expect(countEffectiveLines(sourceCode, true, false)).toBe(2);
    expect(countEffectiveLines(sourceCode, false, false, 1, 2)).toBe(2);
  });
});
