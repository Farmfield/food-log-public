#!/usr/bin/env node
const path = require('node:path');
const { buildDistribution, DEFAULT_REPOSITORY } = require('./lib/distribution.cjs');

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--no-qr-docs') options.qrDocDir = null;
    else if (arg === '--no-readme') options.updateReadme = false;
    else if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const value = argv[++i];
      if (value === undefined) throw new Error(`Missing value for --${key}`);
      if (key === 'input') options.input = value;
      else if (key === 'out') options.outDir = value;
      else if (key === 'qr-dir') options.qrDocDir = value;
      else if (key === 'repository') options.repository = value;
      else if (key === 'tag') options.tag = value;
      else if (key === 'generated-at') options.generatedAt = value;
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
    console.log('Usage: node scripts/build-distribution.cjs [--input <archive.zab>] [--out <dir>] [--qr-dir <dir>] [--repository <owner/repo>] [--tag v<version>] [--no-qr-docs] [--no-readme]');
    return;
  }
  const root = options.root ? path.resolve(options.root) : path.resolve(__dirname, '..');
  const result = await buildDistribution({ ...options, root, repository: options.repository || DEFAULT_REPOSITORY, logger: line => console.log(line) });
  const { distribution, outDir } = result;
  console.log(`Built distribution for ${distribution.appName} ${distribution.version} (${distribution.packages.length} device packages) in ${outDir}`);
  console.log(`Input archive: ${result.inputPath} (SHA-256 ${result.inputSha256})`);
  for (const pkg of distribution.packages) {
    console.log(`  ${pkg.id}: ${pkg.filename} (${pkg.size} bytes, ${pkg.deviceSources.length} sources, ${pkg.models.length} models)`);
  }
  console.log(`Manifest: distribution.json, archive: ${distribution.archive.filename}, generated: ${distribution.generatedAt}`);
}

main().catch(error => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
