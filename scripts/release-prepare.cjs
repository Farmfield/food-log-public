#!/usr/bin/env node
// Build the application, then generate and verify the distribution from the
// exact archive produced by that build step (never an older archive with the
// same version).
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { readBuildRecord } = require('./lib/build-output.cjs');
const { buildDistribution, verifyDistribution } = require('./lib/distribution.cjs');

const root = path.resolve(__dirname, '..');

async function main() {
  const config = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  const version = config.app.version.name;
  // Windows cannot spawn npm.cmd directly. Invoke the same two build stages via Node.
  for (const script of ['prepare-targets.cjs', 'build-release.cjs']) {
    const build = spawnSync(process.execPath, [path.join(__dirname, script)], { cwd: root, stdio: 'inherit' });
    if (build.error) throw build.error;
    if (build.status !== 0) process.exit(build.status || 1);
  }
  const record = readBuildRecord(root, version);
  console.log(`Using exact build archive: ${record.archive} (SHA-256 ${record.sha256})`);
  const built = await buildDistribution({ root, input: record.archive });
  const verified = await verifyDistribution({ root, dir: built.outDir });
  console.log(`Release prepared: ${verified.distribution.packages.length} packages for version ${verified.distribution.version}.`);
}

if (require.main === module) {
  main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
}
