#!/usr/bin/env node
const path = require('node:path');
const { verifyDistribution, DEFAULT_OUT_DIR } = require('./lib/distribution.cjs');

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--remote') options.remote = true;
    else if (arg === '--offline') options.remote = false;
    else if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const value = argv[++i];
      if (value === undefined) throw new Error(`Missing value for --${key}`);
      if (key === 'dir') options.dir = value;
      else if (key === 'root') options.root = value;
      else throw new Error(`Unknown option --${key}`);
    } else {
      throw new Error(`Unexpected argument: ${arg}`);
    }
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log('Usage: node scripts/verify-distribution.cjs [--dir release/distribution] [--remote]');
    return;
  }
  const root = options.root ? path.resolve(options.root) : path.resolve(__dirname, '..');
  const result = await verifyDistribution({ ...options, root, dir: options.dir || path.join(root, DEFAULT_OUT_DIR) });
  const { distribution } = result;
  console.log(`Verified distribution: ${distribution.appName} ${distribution.version}, ${distribution.packages.length} device packages, ${distribution.packages.reduce((sum, pkg) => sum + pkg.deviceSources.length, 0)} device sources, ${distribution.packages.reduce((sum, pkg) => sum + pkg.models.length, 0)} model families.`);
  console.log('Local package bytes, nested CRCs, application identities, device mappings, credentials checks, QR decoding, manifest and SHA256SUMS are valid.');
  if (options.remote) {
    for (const remote of result.remoteResults) {
      const label = remote.name || remote.id;
      console.log(`Remote OK ${label}: HTTP ${remote.status}, ${remote.redirects} redirect(s), ${remote.size} bytes, SHA-256 ${remote.sha256.slice(0, 16)}…, Content-Type ${remote.contentType || '(none)'}, Content-Length ${remote.contentLength || '(none)'}`);
    }
    console.log(`Remote verification checked ${result.remoteResults.length} published distribution assets including manifest, checksums, QR images, full archive, documentation and license notices.`);
  }
}

main().catch(error => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
