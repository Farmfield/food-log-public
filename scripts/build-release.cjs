#!/usr/bin/env node
// Wraps the Zeus build so the exact archive produced by this invocation is
// known and passed explicitly to notice packaging and verification.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { snapshotDistZabs, selectBuiltArchive, writeBuildRecord } = require('./lib/build-output.cjs');
const { prepareReleaseArchive } = require('./package-notices.cjs');
const { verifyPackageFile } = require('./verify-package.cjs');

const root = path.resolve(__dirname, '..');

async function main() {
  const config = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  const version = config.app.version.name;
  const before = snapshotDistZabs(root);
  const build = spawnSync(process.execPath, [path.join(__dirname, 'zeus.cjs'), 'build', '--js2bin=false'], {
    cwd: root,
    stdio: 'inherit'
  });
  if (build.error) throw build.error;
  if (build.status !== 0) process.exit(build.status || 1);
  const archive = selectBuiltArchive(root, version, before);
  await prepareReleaseArchive(archive, root);
  await verifyPackageFile({ root, supplied: archive, preview: false });
  const digest = crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
  const record = {
    schemaVersion: 1,
    appId: config.app.appId,
    version,
    versionCode: config.app.version.code,
    archive,
    size: fs.statSync(archive).size,
    sha256: digest,
    generatedAt: new Date().toISOString()
  };
  const recordPath = writeBuildRecord(root, record);
  console.log(`Build archive selected: ${archive} (SHA-256 ${digest})`);
  console.log(`Build record written: ${recordPath}`);
}

if (require.main === module) {
  main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
}
