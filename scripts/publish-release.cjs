#!/usr/bin/env node
// Publish an already prepared and verified distribution directory to GitHub Releases.
// Requires the GitHub CLI (gh) to be authenticated. Uses no embedded credentials.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { verifyDistribution, loadProject, sha256, listFilesRecursive, DEFAULT_OUT_DIR } = require('./lib/distribution.cjs');

function parseArgs(argv) {
  const options = {};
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
      else if (key === 'repo') options.repo = value;
      else if (key === 'tag') options.tag = value;
      else if (key === 'notes-file') options.notesFile = value;
      else if (key === 'title') options.title = value;
      else throw new Error(`Unknown option --${key}`);
    } else {
      throw new Error(`Unexpected argument: ${arg}`);
    }
  }
  return options;
}

function gh(args, options = {}) {
  try {
    return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...options }).trim();
  } catch (error) {
    const stderr = error.stderr ? error.stderr.toString().trim() : '';
    const wrapped = new Error(`gh ${args.join(' ')} failed: ${stderr || error.message}`);
    wrapped.stderr = stderr;
    wrapped.status = error.status;
    throw wrapped;
  }
}

function tryReleaseView(tag, repo) {
  try {
    return JSON.parse(gh(['release', 'view', tag, '--repo', repo, '--json', 'assets,tagName,url,isDraft,isPrerelease']));
  } catch (error) {
    if (/not found|404|release not found/i.test(`${error.message} ${error.stderr || ''}`)) return null;
    throw error;
  }
}

function defaultNotes(distribution) {
  const totalSources = distribution.packages.reduce((sum, pkg) => sum + pkg.deviceSources.length, 0);
  const totalModels = distribution.packages.reduce((sum, pkg) => sum + pkg.models.length, 0);
  return [
    `${distribution.appName} ${distribution.version} (version code ${distribution.versionCode}).`,
    '',
    `- Full multi-device archive: **${distribution.archive.filename}** (${distribution.archive.size} bytes).`,
    `- ${distribution.packages.length} device-specific installation ZIPs for ${totalModels} watch model families and ${totalSources} device source IDs.`,
    '- One Developer Mode QR image per device bundle, `distribution.json`, `SHA256SUMS.txt`, compatibility list and license notices.',
    '- **GitHub-hosted QR installation is experimental:** package downloads and SHA-256 checksums are verified, but scanning these QR codes through Zepp Developer Mode has not yet been confirmed on hardware.',
    '- Local Wi-Fi Zeus preview remains the hardware-tested installation method.',
    '',
    'Nutrition sync requires [Health Bridge Public](https://github.com/Farmfield/Health-Bridge-Public) on Android and a pairing token. No personal token is included in the packages.'
  ].join('\n');
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log('Usage: node scripts/publish-release.cjs [--dir release/distribution] [--repo owner/repo] [--tag v<version>] [--notes-file <file>] [--dry-run] [--create]');
    return;
  }
  const root = options.root ? path.resolve(options.root) : path.resolve(__dirname, '..');
  const dir = path.resolve(root, options.dir || DEFAULT_OUT_DIR);
  const checked = await verifyDistribution({ root, dir, remote: false });
  const distribution = checked.distribution;
  const repo = options.repo || distribution.repository;
  const tag = options.tag || distribution.releaseTag;
  if (tag !== distribution.releaseTag) throw new Error(`Tag ${tag} does not match distribution.json releaseTag ${distribution.releaseTag}`);
  const notesFile = options.notesFile ? path.resolve(options.notesFile) : null;
  if (notesFile && !fs.existsSync(notesFile)) throw new Error(`Release notes file not found: ${notesFile}`);

  let release = tryReleaseView(tag, repo);
  if (!release) {
    if (!options.create) {
      throw new Error(`Release ${tag} does not exist in ${repo}. Create a draft release with the full .zab asset first, or pass --create.`);
    }
    if (options.dryRun) {
      console.log(`DRY RUN: would create release ${tag} in ${repo} and upload all assets.`);
      return;
    }
    const title = options.title || `${distribution.appName} ${distribution.version}`;
    const createArgs = ['release', 'create', tag, '--repo', repo, '--title', title, '--target', 'main'];
    if (notesFile) createArgs.push('--notes-file', notesFile);
    else createArgs.push('--notes', defaultNotes(distribution));
    gh(createArgs);
    release = tryReleaseView(tag, repo);
    if (!release) throw new Error(`Release ${tag} was created but could not be read back`);
  }

  const remoteAssets = new Map((release.assets || []).map(asset => [asset.name, asset]));
  const files = listFilesRecursive(dir).sort();
  const toUpload = [];
  const toReplace = [];
  const unchanged = [];
  for (const name of files) {
    const filePath = path.join(dir, name);
    const localDigest = `sha256:${sha256(fs.readFileSync(filePath))}`;
    const remote = remoteAssets.get(name);
    if (!remote) {
      toUpload.push(filePath);
      continue;
    }
    if (remote.digest && remote.digest === localDigest) {
      unchanged.push(name);
      continue;
    }
    const immutablePackage = /\.(?:zip|zab|zpk)$/i.test(name);
    if (immutablePackage) {
      throw new Error(`Refusing to replace already published package asset ${name}: remote ${remote.digest || 'unknown digest'}, local ${localDigest}`);
    }
    if (!remote.digest) {
      // Without a digest, only replace non-package metadata; packages never reach this point.
      toReplace.push(filePath);
      continue;
    }
    toReplace.push(filePath);
  }

  console.log(`Release ${tag} in ${repo}: ${toUpload.length} new, ${toReplace.length} updated metadata, ${unchanged.length} already current.`);
  if (options.dryRun) {
    for (const file of toUpload) console.log(`  would upload ${path.basename(file)}`);
    for (const file of toReplace) console.log(`  would update ${path.basename(file)}`);
    return;
  }
  if (toUpload.length > 0) gh(['release', 'upload', tag, '--repo', repo, ...toUpload]);
  if (toReplace.length > 0) gh(['release', 'upload', tag, '--repo', repo, '--clobber', ...toReplace]);
  if (notesFile) gh(['release', 'edit', tag, '--repo', repo, '--notes-file', notesFile]);
  console.log(`Published ${files.length} distribution file(s) to ${release.url || `https://github.com/${repo}/releases/tag/${tag}`}.`);
}

main().catch(error => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
