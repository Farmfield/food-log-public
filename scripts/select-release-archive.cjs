#!/usr/bin/env node
// Select exactly one completed multi-device .zab asset from the target release.
const fs = require('node:fs');
const path = require('node:path');
const { validateReleaseTag } = require('./lib/release-tag.cjs');
const { createGhAdapter } = require('./lib/release-publishing.cjs');

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const value = argv[++i];
      if (value === undefined) throw new Error(`Missing value for --${key}`);
      if (key === 'root') options.root = value;
      else if (key === 'github-output') options.githubOutput = value;
      else throw new Error(`Unknown option --${key}`);
    } else {
      throw new Error(`Unexpected argument: ${arg}`);
    }
  }
  return options;
}

async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.help) {
    console.log('Usage: node scripts/select-release-archive.cjs [--root <dir>] [--github-output <file>]');
    return;
  }
  const root = options.root ? path.resolve(options.root) : path.resolve(__dirname, '..');
  const appConfig = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error('GITHUB_REPOSITORY is missing or invalid');
  const tag = validateReleaseTag(appConfig, process.env.TAG);
  const adapter = createGhAdapter();
  const release = await adapter.getRelease(tag, repo);
  if (!release) throw new Error(`Release ${tag} was not found in ${repo}`);
  const archives = (release.assets || []).filter(asset => asset.name.endsWith('.zab'));
  if (archives.length !== 1) {
    throw new Error(`Release ${tag} must contain exactly one full .zab archive; found ${archives.length}${archives.length ? ': ' + archives.map(asset => asset.name).join(', ') : ''}`);
  }
  const archive = archives[0];
  if (!/^[A-Za-z0-9._-]+\.zab$/.test(archive.name)) throw new Error(`Unsafe release archive filename: ${archive.name}`);
  if (archive.state !== undefined && archive.state !== 'uploaded') throw new Error(`Release archive ${archive.name} is not uploaded (state: ${archive.state})`);
  if (options.githubOutput) fs.appendFileSync(options.githubOutput, `archive=${archive.name}\n`);
  console.log(archive.name);
}

if (require.main === module) {
  main().catch(error => { console.error(error.message || error); process.exitCode = 1; });
}

module.exports = { main };
