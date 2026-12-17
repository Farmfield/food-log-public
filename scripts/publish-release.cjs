#!/usr/bin/env node
// Publish an already prepared and verified distribution directory to GitHub Releases.
// Requires the GitHub CLI (gh) to be authenticated. Uses no embedded credentials.
const path = require('node:path');
const { publishRelease } = require('./lib/release-publishing.cjs');

function parseArgs(argv, env = process.env) {
  // npm may consume --dry-run before the script sees its arguments.
  const options = { dryRun: /^(true|1)$/i.test(env.npm_config_dry_run || '') };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--create') options.create = true;
    else if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const value = argv[++i];
      if (value === undefined) throw new Error(`Missing value for --${key}`);
      if (key === 'dir') options.dir = value;
      else if (key === 'root') options.root = value;
      else if (key === 'repo') options.repository = value;
      else if (key === 'tag') options.tag = value;
      else if (key === 'notes-file') options.notesFile = value;
      else if (key === 'title') options.title = value;
      else if (key === 'target') options.target = value;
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
    console.log('Usage: node scripts/publish-release.cjs [--dir release/distribution] [--repo owner/repo] [--tag v<version>] [--notes-file <file>] [--dry-run] [--create]');
    return;
  }
  const root = options.root ? path.resolve(options.root) : path.resolve(__dirname, '..');
  const result = await publishRelease({ ...options, root });
  if (result.dryRun) {
    console.log('Dry run complete. No release changes made.');
    return;
  }
  console.log(`Published ${result.uploaded.length + result.replaced.length} updated asset(s); ${result.unchanged.length} already current; release ${result.tag} is ${result.release.isDraft ? 'draft' : 'published'}.`);
  if (result.publishedNow) console.log(`Draft release ${result.tag} was published after inventory validation.`);
  if (Array.isArray(result.remoteResults)) {
    console.log(`Public unauthenticated verification checked ${result.remoteResults.length} release asset(s).`);
  }
  if (result.release && result.release.url) console.log(result.release.url);
}

module.exports = { parseArgs };
if (require.main === module) main().catch(error => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
