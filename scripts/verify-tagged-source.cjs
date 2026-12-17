#!/usr/bin/env node
// Confirm the release tag points at a commit whose app.json matches the
// checked-out application version before any release archive is downloaded.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { validateApplicationIdentity } = require('./lib/release-tag.cjs');

function gh(args) {
  try {
    return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (error) {
    const stderr = error.stderr ? error.stderr.toString().trim() : '';
    throw new Error(`gh ${args.join(' ')} failed: ${stderr || error.message}`);
  }
}

function getTaggedAppConfig(repo, tag, exec = gh) {
  const raw = exec(['api', `repos/${repo}/contents/app.json?ref=${encodeURIComponent(tag)}`]);
  const payload = JSON.parse(raw);
  if (!payload || typeof payload.content !== 'string') throw new Error(`Tag ${tag} does not contain an app.json file in ${repo}`);
  const text = Buffer.from(payload.content.replace(/\s+/g, ''), 'base64').toString('utf8');
  return JSON.parse(text);
}

function main() {
  const repo = process.env.GITHUB_REPOSITORY;
  const tag = process.env.TAG;
  if (!repo || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error('GITHUB_REPOSITORY is missing or invalid');
  if (!tag || !/^[A-Za-z0-9._-]+$/.test(tag)) throw new Error('TAG is missing or invalid');
  const root = path.resolve(__dirname, '..');
  const appConfig = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  const tagged = getTaggedAppConfig(repo, tag);
  validateApplicationIdentity(appConfig, tagged, `app.json at tag ${tag}`);
  console.log(`Verified ${tag} source revision in ${repo} matches app.json version ${appConfig.app.version.name} (code ${appConfig.app.version.code}).`);
}

if (require.main === module) {
  try { main(); } catch (error) { console.error(error.message || error); process.exitCode = 1; }
}

module.exports = { getTaggedAppConfig, main };
