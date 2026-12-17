#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { validateReleaseTag } = require('./lib/release-tag.cjs');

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
      else if (key === 'tag') options.tag = value;
      else if (key === 'github-output') options.githubOutput = value;
      else throw new Error(`Unknown option --${key}`);
    } else {
      throw new Error(`Unexpected argument: ${arg}`);
    }
  }
  return options;
}

function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.help) {
    console.log('Usage: node scripts/resolve-release-tag.cjs [--tag <tag>] [--root <dir>] [--github-output <file>]');
    return;
  }
  const root = options.root ? path.resolve(options.root) : path.resolve(__dirname, '..');
  const appConfig = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  const inputTag = options.tag !== undefined ? options.tag : process.env.INPUT_TAG;
  const tag = validateReleaseTag(appConfig, inputTag);
  const outputs = {
    tag,
    version: appConfig.app.version.name,
    version_code: String(appConfig.app.version.code)
  };
  for (const [key, value] of Object.entries(outputs)) console.log(`${key}=${value}`);
  if (options.githubOutput) {
    fs.appendFileSync(options.githubOutput, Object.entries(outputs).map(([key, value]) => `${key}=${value}`).join('\n') + '\n');
  }
}

if (require.main === module) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}

module.exports = { main };
