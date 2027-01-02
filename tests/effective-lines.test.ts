import type { TSESLint, TSESTree } from '@typescript-eslint/utils';
import {
  countEffectiveLines,
  createEffectiveLineCounter
} from '../src/rules/utils/effective-lines';

const createMockSourceCode = (
  text: string,
  comments: Array<{ startLine: number; endLine: number } | { loc?: undefined }> = [],
  includeLinesProperty = true
): TSESLint.SourceCode => {
  const splitLines = text.split(/\r?\n/u);
  const astComments = comments.map((comment) => {
    if ('startLine' in comment) {
      return {
        loc: {
          start: { line: comment.startLine, column: 0 },
          end: { line: comment.endLine, column: 0 }
        }
      } as TSESTree.Comment;
    }
    return {} as TSESTree.Comment;
  });

  return {
    ...(includeLinesProperty ? { lines: splitLines } : {}),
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

  it('supports bounded slices, clamping, and inverted ranges', () => {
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
      { startLine: 6, endLine: 6 },
      { loc: undefined }
    ]);
    const counter = createEffectiveLineCounter(sourceCode, true, true);

    expect(counter(2, 6)).toBe(1);
    expect(counter(4, 7)).toBe(2);
    expect(counter(0, 100)).toBe(2);
    expect(counter(5, 3)).toBe(0);
    expect(counter(10, 12)).toBe(0);
  });

  it('falls back to getText().split when sourceCode.lines is absent', () => {
    const sourceCode = createMockSourceCode('const a = 1;\n\nconst b = 2;', [], false);
    expect(countEffectiveLines(sourceCode, true, false)).toBe(2);
    expect(countEffectiveLines(sourceCode, false, false, 1, 2)).toBe(2);
  });
});
