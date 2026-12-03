const fs = require('node:fs');
const path = require('node:path');

const distDir = path.join(__dirname, '..', 'dist');
const cjsIndexPath = path.join(distDir, 'index.js');

if (!fs.existsSync(cjsIndexPath)) {
  process.exit(0);
}

const mjsContent = [
  "import cjsModule from './index.js';",
  '',
  'const plugin = cjsModule.default ?? cjsModule;',
  '',
  'export const rules = plugin.rules;',
  'export const configs = plugin.configs;',
  'export const flatConfigs = plugin.flatConfigs;',
  'export default plugin;',
  ''
].join('\n');

const dmtsContent = [
  "import type * as CjsIndex from './index.js';",
  '',
  'declare const plugin: typeof CjsIndex.default;',
  '',
  'export declare const rules: typeof CjsIndex.rules;',
  'export declare const configs: typeof CjsIndex.configs;',
  'export declare const flatConfigs: typeof CjsIndex.flatConfigs;',
  'export default plugin;',
  ''
].join('\n');

fs.writeFileSync(path.join(distDir, 'index.mjs'), mjsContent, 'utf8');
fs.writeFileSync(path.join(distDir, 'index.d.mts'), dmtsContent, 'utf8');
