const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { verifyDistribution, sha256, listDistributionFiles, DEFAULT_OUT_DIR } = require('./distribution.cjs');
const { validateReleaseTag, validateApplicationIdentity } = require('./release-tag.cjs');
const { LEGACY_RELEASE_ASSETS } = require('./remote-verification.cjs');

function normalizeRepository(value) {
  return String(value)
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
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

function isNotFoundError(error) {
  return /HTTP 404|\bNot Found\b|release not found/i.test(`${error.message || ''} ${error.stderr || ''}`);
}

function normalizeRelease(data) {
  return {
    tagName: data.tag_name,
    url: data.html_url || null,
    isDraft: Boolean(data.draft),
    isPrerelease: Boolean(data.prerelease),
    targetCommitish: data.target_commitish || null,
    assets: (data.assets || []).map(asset => ({
      id: asset.id,
      name: asset.name,
      size: asset.size,
      digest: asset.digest === undefined ? null : asset.digest,
      state: asset.state
    }))
  };
}

function createGhAdapter(options = {}) {
  const exec = options.exec || (args => {
    try {
      return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    } catch (error) {
      const stderr = error.stderr ? error.stderr.toString().trim() : '';
      const wrapped = new Error(`gh ${args.join(' ')} failed: ${stderr || error.message}`);
      wrapped.stderr = stderr;
      wrapped.status = error.status;
      throw wrapped;
    }
  });
  const apiJson = (endpoint, notFoundAllowed = false) => {
    let raw;
    try {
      raw = exec(['api', endpoint]);
    } catch (error) {
      if (notFoundAllowed && isNotFoundError(error)) return null;
      throw error;
    }
    return JSON.parse(raw);
  };
  return {
    async getRelease(tag, repo) {
      const data = apiJson(`repos/${repo}/releases/tags/${encodeURIComponent(tag)}`, true);
      if (data) return normalizeRelease(data);
      // The by-tag endpoint only guarantees published releases. Authenticated
      // release listings also include drafts, including immediately after creation.
      for (let page = 1; ; page++) {
        const releases = apiJson(`repos/${repo}/releases?per_page=100&page=${page}`);
        const draft = releases.find(item => item.draft && item.tag_name === tag);
        if (draft) return normalizeRelease(draft);
        if (releases.length < 100) return null;
      }
    },
    async getTaggedAppConfig(repo, tag) {
      const payload = apiJson(`repos/${repo}/contents/app.json?ref=${encodeURIComponent(tag)}`);
      if (!payload || typeof payload.content !== 'string') throw new Error(`Tag ${tag} does not contain app.json in ${repo}`);
      return JSON.parse(Buffer.from(payload.content.replace(/\s+/g, ''), 'base64').toString('utf8'));
    },
    async createDraftRelease({ tag, repo, title, notes, notesFile, target = 'main' }) {
      const args = ['release', 'create', tag, '--repo', repo, '--title', title, '--target', target, '--draft', '--verify-tag'];
      if (notesFile) args.push('--notes-file', notesFile);
      else args.push('--notes', notes || '');
      exec(args);
    },
    async uploadAsset({ tag, repo, filePath, clobber }) {
      const args = ['release', 'upload', tag, '--repo', repo];
      if (clobber) args.push('--clobber');
      args.push(filePath);
      exec(args);
    },
    async updateNotes({ tag, repo, notesFile }) {
      exec(['release', 'edit', tag, '--repo', repo, '--notes-file', notesFile]);
    },
    async setDraft({ tag, repo, draft }) {
      exec(['release', 'edit', tag, '--repo', repo, `--draft=${draft ? 'true' : 'false'}`]);
    }
  };
}

function validateAuthenticatedInventory(inventory, expected) {
  const { tag, localAssets, allowedLegacy } = expected;
  assert.ok(inventory && typeof inventory === 'object', 'GitHub release inventory is missing');
  assert.equal(inventory.tagName, tag, 'GitHub release tag mismatch');
  assert.ok(Array.isArray(inventory.assets), 'GitHub release inventory has no assets');
  const remote = new Map();
  for (const asset of inventory.assets) {
    if (remote.has(asset.name)) throw new Error(`Duplicate asset in authenticated release inventory: ${asset.name}`);
    remote.set(asset.name, asset);
  }
  const localByName = new Map(localAssets.map(asset => [asset.name, asset]));
  const legacy = new Set(allowedLegacy || []);
  for (const name of remote.keys()) {
    if (!localByName.has(name) && !legacy.has(name)) throw new Error(`Unexpected asset in authenticated release inventory: ${name}`);
  }
  for (const local of localAssets) {
    const remoteAsset = remote.get(local.name);
    if (!remoteAsset) throw new Error(`Missing required asset after upload: ${local.name}`);
    if (remoteAsset.state !== undefined && remoteAsset.state !== 'uploaded') {
      throw new Error(`Release asset ${local.name} is not in uploaded state (state: ${remoteAsset.state})`);
    }
    if (Number(remoteAsset.size) !== local.size) {
      throw new Error(`Release asset ${local.name} size mismatch after upload: expected ${local.size}, got ${remoteAsset.size}`);
    }
    if (remoteAsset.digest !== local.digest) {
      throw new Error(`Release asset ${local.name} digest mismatch after upload: expected ${local.digest}, got ${remoteAsset.digest}`);
    }
  }
}

async function publishRelease(options = {}) {
  const root = fs.realpathSync.native(path.resolve(options.root || path.join(__dirname, '..', '..')));
  const appConfig = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  const distDir = path.resolve(root, options.dir || DEFAULT_OUT_DIR);
  const tag = validateReleaseTag(appConfig, options.tag);
  const notesFile = options.notesFile ? path.resolve(root, options.notesFile) : null;
  if (notesFile && !fs.existsSync(notesFile)) throw new Error(`Release notes file not found: ${notesFile}`);

  const checked = await verifyDistribution({ root, dir: distDir, remote: false });
  const distribution = checked.distribution;
  assert.equal(distribution.releaseTag, tag, `distribution.json releaseTag ${distribution.releaseTag} does not match validated tag ${tag}`);
  const repo = normalizeRepository(options.repository || distribution.repository);
  assert.equal(repo, distribution.repository, `Publishing repository ${repo} does not match distribution.repository ${distribution.repository}`);

  const localAssets = listDistributionFiles(distDir).sort().map(name => {
    const filePath = path.join(distDir, name);
    const buffer = fs.readFileSync(filePath);
    return { name, filePath, size: buffer.length, digest: `sha256:${sha256(buffer)}` };
  });
  const legacyKey = `${repo}@${tag}`;
  const allowedLegacy = options.allowedLegacyAssets ?? LEGACY_RELEASE_ASSETS[legacyKey] ?? [];
  const adapter = options.adapter || createGhAdapter();

  let release = await adapter.getRelease(tag, repo);
  let createdDraft = false;
  if (!release) {
    if (!options.create) {
      throw new Error(`Release ${tag} does not exist in ${repo}. Create a draft release with the full .zab asset first, or pass --create.`);
    }
    if (options.dryRun) {
      console.log(`DRY RUN: would create draft release ${tag} in ${repo} and upload ${localAssets.length} asset(s).`);
      return { dryRun: true, tag, repo, createdDraft: true, uploaded: [], replaced: [], unchanged: [], publishedNow: false, required: localAssets.map(a => a.name) };
    }
    await adapter.createDraftRelease({
      tag,
      repo,
      title: options.title || `${distribution.appName} ${distribution.version}`,
      notes: notesFile ? null : defaultNotes(distribution),
      notesFile: notesFile || undefined,
      target: options.target || 'main'
    });
    createdDraft = true;
    release = await adapter.getRelease(tag, repo);
    if (!release) throw new Error(`Release ${tag} was created but could not be read back`);
    assert.equal(release.isDraft, true, 'New release must remain a draft until verification passes');
  }

  const taggedConfig = await adapter.getTaggedAppConfig(repo, tag);
  validateApplicationIdentity(appConfig, taggedConfig, `app.json at tag ${tag}`);
  assert.equal(release.tagName, tag, `Release tag mismatch: expected ${tag}, got ${release.tagName}`);

  const remoteByName = new Map();
  for (const asset of release.assets || []) {
    if (remoteByName.has(asset.name)) throw new Error(`Duplicate asset in release inventory: ${asset.name}`);
    remoteByName.set(asset.name, asset);
  }
  const localNames = new Set(localAssets.map(asset => asset.name));
  const legacy = new Set(allowedLegacy);
  for (const name of remoteByName.keys()) {
    if (!localNames.has(name) && !legacy.has(name)) throw new Error(`Unexpected asset already present on release ${tag}: ${name}`);
  }

  const toUpload = [];
  const toReplace = [];
  const unchanged = [];
  for (const local of localAssets) {
    const remote = remoteByName.get(local.name);
    if (!remote) {
      toUpload.push(local);
      continue;
    }
    if (remote.digest === local.digest && Number(remote.size) === local.size) {
      unchanged.push(local.name);
      continue;
    }
    const immutable = /\.(?:zip|zab|zpk)$/i.test(local.name);
    if (immutable) {
      throw new Error(`Refusing to replace already published package asset ${local.name}: remote ${remote.digest || 'unknown digest'}/${remote.size ?? 'unknown size'}, local ${local.digest}/${local.size}`);
    }
    toReplace.push(local);
  }

  console.log(`Release ${tag} in ${repo}: ${toUpload.length} new, ${toReplace.length} updated metadata, ${unchanged.length} already current.${release.isDraft ? ' (draft)' : ' (published)'}`);
  if (options.dryRun) {
    for (const asset of toUpload) console.log(`  would upload ${asset.name}`);
    for (const asset of toReplace) console.log(`  would update ${asset.name}`);
    if (release.isDraft) console.log('  would validate authenticated inventory, publish draft, then verify public downloads');
    return { dryRun: true, tag, repo, createdDraft, uploaded: [], replaced: [], unchanged, publishedNow: false, required: localAssets.map(a => a.name) };
  }

  const uploaded = [];
  const replaced = [];
  try {
    for (const asset of toUpload) {
      await adapter.uploadAsset({ tag, repo, filePath: asset.filePath, clobber: false });
      uploaded.push(asset.name);
    }
    for (const asset of toReplace) {
      await adapter.uploadAsset({ tag, repo, filePath: asset.filePath, clobber: true });
      replaced.push(asset.name);
    }
    if (notesFile && !createdDraft) await adapter.updateNotes({ tag, repo, notesFile });
  } catch (error) {
    throw new Error(`Upload interrupted for release ${tag} in ${repo}; release was left ${release.isDraft ? 'as a draft' : 'published'}: ${error.message}`);
  }

  const inventory = await adapter.getRelease(tag, repo);
  validateAuthenticatedInventory(inventory, { tag, localAssets, allowedLegacy });

  let finalRelease = inventory;
  let publishedNow = false;
  if (inventory.isDraft) {
    await adapter.setDraft({ tag, repo, draft: false });
    publishedNow = true;
    finalRelease = await adapter.getRelease(tag, repo);
    if (!finalRelease || finalRelease.isDraft !== false) throw new Error(`Release ${tag} did not transition from draft to published`);
  } else if (release.isDraft === false) {
    // Existing published release: inventory verified, publish status is untouched.
    finalRelease = inventory;
  }

  let remoteResult = null;
  try {
    const verifyRemote = options.verifyRemote || (context => verifyDistribution({ root, dir: distDir, remote: true, ...context.verifyRemoteOptions }));
    remoteResult = await verifyRemote({
      root,
      dir: distDir,
      distribution,
      publishedNow,
      tag,
      repo,
      verifyRemoteOptions: options.verifyRemoteOptions || {}
    });
  } catch (error) {
    if (publishedNow) {
      try {
        await adapter.setDraft({ tag, repo, draft: true });
      } catch (rollbackError) {
        throw new Error(`Public verification failed after publishing release ${tag}, and returning it to draft also failed: ${error.message}; rollback: ${rollbackError.message}`);
      }
      throw new Error(`Public verification failed; release ${tag} was returned to draft: ${error.message}`);
    }
    throw error;
  }

  return {
    dryRun: false,
    tag,
    repo,
    release: finalRelease,
    createdDraft,
    uploaded,
    replaced,
    unchanged,
    publishedNow,
    notesUpdated: Boolean(notesFile && !createdDraft),
    remoteResults: remoteResult && remoteResult.remoteResults ? remoteResult.remoteResults : remoteResult,
    inventory
  };
}

module.exports = {
  normalizeRepository,
  defaultNotes,
  normalizeRelease,
  createGhAdapter,
  validateAuthenticatedInventory,
  publishRelease
};
