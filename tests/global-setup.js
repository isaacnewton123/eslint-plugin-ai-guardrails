const { execFileSync } = require('node:child_process');
const path = require('node:path');

module.exports = async function globalSetup() {
  const repoRoot = path.resolve(__dirname, '..');
  const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');

  execFileSync(process.execPath, [tscBin, '-p', 'tsconfig.json'], { cwd: repoRoot });
  execFileSync(process.execPath, [path.join(repoRoot, 'scripts', 'postbuild-cli.js')], {
    cwd: repoRoot
  });
  execFileSync(process.execPath, [path.join(repoRoot, 'scripts', 'postbuild-esm.js')], {
    cwd: repoRoot
  });
};
