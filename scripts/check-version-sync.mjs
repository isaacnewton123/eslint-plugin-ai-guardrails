import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const pkgPath = path.join(repoRoot, 'package.json');
const distIndexPath = path.join(repoRoot, 'dist', 'index.js');

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const pkgVersion = pkg.version;

if (typeof pkgVersion !== 'string' || pkgVersion.trim() === '') {
  console.error('Error: "version" in package.json is missing or empty.');
  process.exit(1);
}

if (!fs.existsSync(distIndexPath)) {
  console.error(
    'Error: dist/index.js not found. Run "npm run build" before checking version sync.'
  );
  process.exit(1);
}

const require = createRequire(import.meta.url);
const builtModule = require(distIndexPath);
const metaVersion = builtModule?.default?.meta?.version ?? builtModule?.meta?.version;

if (typeof metaVersion !== 'string' || metaVersion.trim() === '') {
  console.error('Error: built dist/index.js plugin.meta.version is missing or empty.');
  process.exit(1);
}

if (pkgVersion !== metaVersion) {
  console.error(
    [
      'Version drift detected!',
      `  package.json version:            ${pkgVersion}`,
      `  src/index.ts (dist/index.js) meta.version: ${metaVersion}`,
      'Update package.json, src/index.ts (plugin.meta.version), and CHANGELOG.md together.'
    ].join('\n')
  );
  process.exit(1);
}

console.log(`Version sync OK: ${pkgVersion} (package.json === dist/index.js plugin.meta.version)`);
