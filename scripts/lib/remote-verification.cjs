const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { decodeQrPng } = require('./qr.cjs');
const { OWNERSHIP_MARKER } = require('./safe-output.cjs');

const DEFAULT_API_BASE = 'https://api.github.com';
const DEFAULT_TIMEOUT_MS = 30000;
const DEFAULT_MAX_BYTES = 64 * 1024 * 1024;
const DEFAULT_ATTEMPTS = 4;
const DEFAULT_RETRY_DELAY_MS = 500;
const RETRYABLE_STATUS = new Set([404, 408, 425, 429, 500, 502, 503, 504]);
const LEGACY_RELEASE_ASSETS = {
  'Farmfield/food-log-public@v0.8.17': ['install-qr.png']
};

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function defaultSleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function headersToObject(headers) {
  if (!headers) return {};
  if (typeof Headers !== 'undefined' && headers instanceof Headers) return Object.fromEntries(headers.entries());
  if (headers instanceof Map) return Object.fromEntries(headers.entries());
  if (Array.isArray(headers)) return Object.fromEntries(headers);
  return { ...headers };
}

function getHeader(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === 'function') return headers.get(name);
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) return value;
  }
  return null;
}

async function fetchWithRedirects(url, options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const maxRedirects = options.maxRedirects ?? 10;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const headers = { 'User-Agent': 'food-log-public-distribution-verifier', ...(options.headers || {}) };
  let current = url;
  const history = [];
  for (let attempt = 0; attempt <= maxRedirects; attempt++) {
    const controller = new AbortController();
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        try { controller.abort(); } catch {}
        reject(new Error(`Request timed out after ${timeoutMs} ms: ${current}`));
      }, timeoutMs);
    });
    try {
      const response = await Promise.race([
        Promise.resolve().then(() => fetchImpl(current, { redirect: 'manual', headers, signal: controller.signal })),
        timeout
      ]);
      if (response.status >= 300 && response.status < 400) {
        const location = getHeader(response.headers, 'location');
        if (!location) throw new Error(`Redirect without Location header from ${current}`);
        history.push({ status: response.status, location, url: current });
        if (response.arrayBuffer) await Promise.race([response.arrayBuffer().catch(() => {}), timeout]);
        current = new URL(location, current).toString();
        continue;
      }
      const contentLength = getHeader(response.headers, 'content-length');
      if (contentLength && /^\d+$/.test(String(contentLength)) && Number(contentLength) > maxBytes) {
        throw new Error(`Response exceeds size limit (${maxBytes} bytes) for ${current}`);
      }
      const arrayBuffer = await Promise.race([response.arrayBuffer(), timeout]);
      const body = Buffer.from(arrayBuffer);
      if (body.length > maxBytes) throw new Error(`Response exceeds size limit (${maxBytes} bytes) for ${current}`);
      return {
        status: response.status,
        headers: headersToObject(response.headers),
        body,
        url: current,
        history
      };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(`Too many redirects while downloading ${url}`);
}

async function fetchWithRetries(url, options = {}) {
  const attempts = Math.max(1, Math.min(options.attempts ?? DEFAULT_ATTEMPTS, 10));
  const delayMs = options.delayMs ?? DEFAULT_RETRY_DELAY_MS;
  const sleep = options.sleep || defaultSleep;
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetchWithRedirects(url, options);
      if (RETRYABLE_STATUS.has(response.status) && attempt < attempts) {
        lastError = new Error(`HTTP ${response.status} while downloading ${url}`);
        await sleep(delayMs * (2 ** (attempt - 1)));
        continue;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt >= attempts) throw error;
      await sleep(delayMs * (2 ** (attempt - 1)));
    }
  }
  throw lastError || new Error(`Failed to download ${url}`);
}

function parseChecksumText(text, label) {
  const entries = new Map();
  for (const line of String(text).trim().split(/\r?\n/)) {
    if (!line) continue;
    const match = /^([0-9a-f]{64})  (.+)$/.exec(line);
    if (!match) throw new Error(`Malformed ${label} line: ${line}`);
    if (entries.has(match[2])) throw new Error(`Duplicate ${label} entry: ${match[2]}`);
    entries.set(match[2], match[1]);
  }
  return entries;
}

function parseReleaseInventory(payload, distribution, expectedFiles, allowedLegacyAssets) {
  assert.ok(payload && typeof payload === 'object', 'Invalid GitHub release metadata');
  assert.equal(payload.tag_name, distribution.releaseTag, 'Published release tag mismatch');
  assert.equal(Boolean(payload.draft), false, `Release ${distribution.releaseTag} is still a draft; public download verification requires a published release`);
  assert.ok(Array.isArray(payload.assets), 'Published release has no asset inventory');
  const assets = new Map();
  for (const asset of payload.assets) {
    assert.ok(asset && typeof asset.name === 'string' && asset.name.length > 0, 'Malformed remote release asset');
    if (assets.has(asset.name)) throw new Error(`Duplicate remote release asset: ${asset.name}`);
    assets.set(asset.name, asset);
  }
  const expectedNames = new Set(expectedFiles.map(file => file.name));
  const allowedLegacy = new Set(allowedLegacyAssets || []);
  for (const name of expectedNames) {
    if (!assets.has(name)) throw new Error(`Missing remote release asset: ${name}`);
  }
  for (const name of assets.keys()) {
    if (!expectedNames.has(name) && !allowedLegacy.has(name)) {
      throw new Error(`Unexpected remote release asset: ${name}`);
    }
  }
  for (const file of expectedFiles) {
    const asset = assets.get(file.name);
    if (asset.state !== undefined && asset.state !== 'uploaded') {
      throw new Error(`Remote release asset ${file.name} is not uploaded (state: ${asset.state})`);
    }
    if (asset.size !== undefined && Number(asset.size) !== file.size) {
      throw new Error(`Remote release asset ${file.name} size mismatch: expected ${file.size}, got ${asset.size}`);
    }
    if (asset.digest !== undefined && asset.digest !== null) {
      const expectedDigest = `sha256:${file.sha256}`;
      if (asset.digest !== expectedDigest) {
        throw new Error(`Remote release asset ${file.name} digest mismatch: expected ${expectedDigest}, got ${asset.digest}`);
      }
    }
  }
  return assets;
}

function assertRemoteDistributionManifest(remote, expected) {
  assert.ok(remote && typeof remote === 'object', 'Remote distribution.json is not an object');
  assert.equal(remote.schemaVersion, expected.schemaVersion, 'Remote distribution.json schemaVersion mismatch');
  assert.equal(remote.appId, expected.appId, 'Remote distribution.json appId mismatch');
  assert.equal(remote.appName, expected.appName, 'Remote distribution.json appName mismatch');
  assert.equal(remote.version, expected.version, 'Remote distribution.json version mismatch');
  assert.equal(remote.versionCode, expected.versionCode, 'Remote distribution.json versionCode mismatch');
  assert.equal(remote.releaseTag, expected.releaseTag, 'Remote distribution.json releaseTag mismatch');
  assert.equal(remote.repository, expected.repository, 'Remote distribution.json repository mismatch');
  assert.equal(remote.generatedAt, expected.generatedAt, 'Remote distribution.json is stale (generation time mismatch)');
  assert.deepEqual(remote.archive, expected.archive, 'Remote distribution.json archive metadata mismatch');
  assert.deepEqual(remote.packages, expected.packages, 'Remote distribution.json packages are stale or mismatched');
  assert.deepEqual(remote, expected, 'Remote distribution.json does not match the expected release');
}

async function verifyRemotePackage(entry, optionsOrFetch) {
  const options = typeof optionsOrFetch === 'function' ? { fetchImpl: optionsOrFetch } : (optionsOrFetch || {});
  const response = await fetchWithRetries(entry.downloadUrl, options);
  assert.equal(response.status, 200, `Remote ${entry.filename} returned HTTP ${response.status}`);
  assert.equal(response.body.length, entry.size, `Remote ${entry.filename} size mismatch`);
  assert.equal(sha256(response.body), entry.sha256, `Remote ${entry.filename} SHA-256 mismatch`);
  return {
    id: entry.id,
    url: entry.downloadUrl,
    status: response.status,
    redirects: response.history.length,
    contentType: getHeader(response.headers, 'content-type'),
    contentLength: getHeader(response.headers, 'content-length'),
    contentDisposition: getHeader(response.headers, 'content-disposition'),
    size: response.body.length,
    sha256: entry.sha256
  };
}

async function verifyRemoteRelease({ root, dir, distribution, fetchImpl, sleep, attempts, delayMs, timeoutMs, maxBytes, apiBaseUrl, allowedLegacyAssets }) {
  const base = `https://github.com/${distribution.repository}/releases/download/${distribution.releaseTag}`;
  const installBase = `zpkd1://github.com/${distribution.repository}/releases/download/${distribution.releaseTag}`;
  for (const pkg of distribution.packages) {
    assert.equal(pkg.downloadUrl, `${base}/${pkg.filename}`, `Package ${pkg.id} download URL does not match intended repository/version/package`);
    assert.equal(pkg.installUrl, `${installBase}/${pkg.filename}`, `Package ${pkg.id} QR payload does not match intended repository/version/package`);
  }
  const localFileNames = [];
  const walk = (current, prefix = '') => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(full, rel);
      else if (rel !== OWNERSHIP_MARKER) localFileNames.push(rel);
    }
  };
  walk(dir);
  localFileNames.sort();
  const expectedFiles = localFileNames.map(name => {
    const filePath = path.join(dir, name);
    const buffer = fs.readFileSync(filePath);
    return { name, path: filePath, size: buffer.length, sha256: sha256(buffer) };
  });
  const expectedByName = new Map(expectedFiles.map(file => [file.name, file]));
  const legacyKey = `${distribution.repository}@${distribution.releaseTag}`;
  const legacyAssets = allowedLegacyAssets ?? LEGACY_RELEASE_ASSETS[legacyKey] ?? [];
  const requestOptions = {
    fetchImpl,
    sleep,
    attempts,
    delayMs,
    timeoutMs: timeoutMs ?? DEFAULT_TIMEOUT_MS,
    maxBytes: maxBytes ?? DEFAULT_MAX_BYTES
  };

  const apiUrl = typeof apiBaseUrl === 'string' && apiBaseUrl.includes('{repo}')
    ? apiBaseUrl.replace('{repo}', distribution.repository).replace('{tag}', encodeURIComponent(distribution.releaseTag))
    : `${(apiBaseUrl || DEFAULT_API_BASE).replace(/\/+$/, '')}/repos/${distribution.repository}/releases/tags/${encodeURIComponent(distribution.releaseTag)}`;
  const apiResponse = await fetchWithRetries(apiUrl, {
    ...requestOptions,
    maxBytes: 8 * 1024 * 1024,
    headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }
  });
  assert.equal(apiResponse.status, 200, `Could not read public release metadata (${apiUrl}): HTTP ${apiResponse.status}`);
  let releasePayload;
  try {
    releasePayload = JSON.parse(apiResponse.body.toString('utf8'));
  } catch (error) {
    throw new Error(`Invalid GitHub release metadata JSON: ${error.message}`);
  }
  parseReleaseInventory(releasePayload, distribution, expectedFiles, legacyAssets);

  const cache = new Map();
  const download = async name => {
    const url = `${base}/${name}`;
    if (!cache.has(url)) cache.set(url, await fetchWithRetries(url, requestOptions));
    return cache.get(url);
  };
  const expectedChecksums = parseChecksumText(fs.readFileSync(path.join(dir, 'SHA256SUMS.txt'), 'utf8'), 'local SHA256SUMS.txt');
  const qrPackages = new Map(distribution.packages.map(pkg => [pkg.qrFilename, pkg]));
  const results = [];
  const order = ['distribution.json', 'SHA256SUMS.txt', ...expectedFiles.map(file => file.name).filter(name => !['distribution.json', 'SHA256SUMS.txt'].includes(name)).sort()];
  for (const name of order) {
    const expected = expectedByName.get(name);
    assert.ok(expected, `Expected publication inventory is missing ${name}`);
    const response = await download(name);
    assert.equal(response.status, 200, `Remote ${name} returned HTTP ${response.status}`);
    assert.equal(response.body.length, expected.size, `Remote ${name} size mismatch`);
    assert.equal(sha256(response.body), expected.sha256, `Remote ${name} SHA-256 mismatch`);

    if (name === 'distribution.json') {
      let remoteManifest;
      try {
        remoteManifest = JSON.parse(response.body.toString('utf8'));
      } catch (error) {
        throw new Error(`Invalid remote distribution.json: ${error.message}`);
      }
      assertRemoteDistributionManifest(remoteManifest, distribution);
    } else if (name === 'SHA256SUMS.txt') {
      const remoteChecksums = parseChecksumText(response.body.toString('utf8'), 'remote SHA256SUMS.txt');
      const expectedNamesWithoutSums = expectedFiles.map(file => file.name).filter(file => file !== 'SHA256SUMS.txt');
      for (const file of expectedNamesWithoutSums) {
        const expectedHash = expectedByName.get(file).sha256;
        assert.equal(expectedChecksums.get(file), expectedHash, `Local SHA256SUMS.txt mismatch for ${file}`);
        assert.ok(remoteChecksums.has(file), `Remote SHA256SUMS.txt is missing ${file}`);
        assert.equal(remoteChecksums.get(file), expectedHash, `Remote SHA256SUMS.txt checksum mismatch for ${file}`);
      }
      for (const file of remoteChecksums.keys()) {
        if (!expectedByName.has(file) || file === 'SHA256SUMS.txt') {
          throw new Error(`Remote SHA256SUMS.txt lists unexpected file: ${file}`);
        }
      }
    } else if (qrPackages.has(name)) {
      const pkg = qrPackages.get(name);
      const decoded = await decodeQrPng(response.body);
      const expectedPayload = `${installBase}/${pkg.filename}`;
      assert.equal(pkg.installUrl, expectedPayload, `Package ${pkg.id} QR payload does not match intended release`);
      assert.equal(decoded.data, expectedPayload, `Remote QR payload mismatch for ${name}`);
      assert.ok(decoded.width >= 300 && decoded.height >= 300, `Remote QR image too small: ${name}`);
    } else if (distribution.archive.filename === name) {
      assert.equal(response.body.length, distribution.archive.size, 'Remote full archive size mismatch');
      assert.equal(sha256(response.body), distribution.archive.sha256, 'Remote full archive SHA-256 mismatch');
    }
    results.push({
      name,
      url: `${base}/${name}`,
      status: response.status,
      redirects: response.history.length,
      size: response.body.length,
      sha256: expected.sha256,
      contentType: getHeader(response.headers, 'content-type'),
      contentLength: getHeader(response.headers, 'content-length')
    });
  }
  return results;
}

module.exports = {
  LEGACY_RELEASE_ASSETS,
  DEFAULT_API_BASE,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_MAX_BYTES,
  fetchWithRedirects,
  fetchWithRetries,
  parseChecksumText,
  parseReleaseInventory,
  assertRemoteDistributionManifest,
  verifyRemotePackage,
  verifyRemoteRelease
};
