/** Returns whether CLI output should emit ANSI color escape codes. */
export const shouldUseColor = (): boolean => {
  const noColor = process.env.NO_COLOR;
  if (noColor !== undefined && noColor !== '') {
    return false;
  }

  const forceColor = process.env.FORCE_COLOR;
  if (forceColor !== undefined && forceColor !== '') {
    const normalized = forceColor.trim().toLowerCase();
    return normalized !== '0' && normalized !== 'false';
  }

  return Boolean(process.stdout.isTTY);
};

const wrap = (code: string, message: string): string =>
  shouldUseColor() ? `\x1b[${code}m${message}\x1b[0m` : message;

/** ANSI terminal color and style formatters for CLI status messages. */
export const c = {
  green: (m: string) => wrap('32', m),
  yellow: (m: string) => wrap('33', m),
  cyan: (m: string) => wrap('36', m),
  red: (m: string) => wrap('31', m),
  magenta: (m: string) => wrap('35', m),
  bold: (m: string) => wrap('1', m)
};
