const fs = require('node:fs');
const path = require('node:path');

const cliPath = path.join(__dirname, '..', 'dist', 'cli.js');

if (!fs.existsSync(cliPath)) {
  process.exit(0);
}

const rawContents = fs.readFileSync(cliPath, 'utf8');
const normalized = rawContents.replace(/\r\n/g, '\n');
const shebang = '#!/usr/bin/env node\n';
const nextContents = normalized.startsWith(shebang)
  ? normalized
  : `${shebang}${normalized}`;

if (nextContents !== rawContents) {
  fs.writeFileSync(cliPath, nextContents, 'utf8');
}

if (process.platform !== 'win32') {
  try {
    fs.chmodSync(cliPath, 0o755);
  } catch {
    // Ignore filesystems that do not support POSIX mode bits.
  }
}
