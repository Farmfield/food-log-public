const fs = require('node:fs');
const path = require('node:path');
const { decodeQrPng } = require('./qr.cjs');

const OWNERSHIP_MARKER = '.distribution-owned.json';
const PROTECTED_SOURCE_DIRS = [
  '.git', '.github', 'app-side', 'app-widget', 'assets', 'docs', 'lib', 'licenses',
  'node_modules', 'page', 'scripts', 'secondary-widget', 'setting', 'tests'
];
const DEFAULT_QR_DOC_RELATIVE = path.join('docs', 'install-qr');

function lstatSafe(target) {
  try {
    return fs.lstatSync(target);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
}

function normalizeForCompare(target) {
  const resolved = path.resolve(target);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function samePath(a, b) {
  return normalizeForCompare(a) === normalizeForCompare(b);
}

function isSameOrInside(child, parent) {
  const normalizedParent = normalizeForCompare(parent);
  const normalizedChild = normalizeForCompare(child);
  const relative = path.relative(normalizedParent, normalizedChild);
  return relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

// Resolve symlinks/junctions in the existing part of a path while preserving
// the missing suffix. Operations use this canonical path so a symlinked parent
// cannot redirect replacement into an unrelated location.
function resolveCanonicalPath(target) {
  const absolute = path.resolve(target);
  const suffix = [];
  let probe = absolute;
  while (!fs.existsSync(probe)) {
    const stat = lstatSafe(probe);
    if (stat && stat.isSymbolicLink()) throw new Error(`Unsafe dangling symbolic link or junction in path: ${probe}`);
    const parent = path.dirname(probe);
    if (parent === probe) break;
    suffix.unshift(path.basename(probe));
    probe = parent;
  }
  let real;
  try {
    real = fs.realpathSync.native(probe);
  } catch (error) {
    throw new Error(`Cannot resolve path ${probe}: ${error.message}`);
  }
  return path.join(real, ...suffix);
}

async function validateOwnershipMarker(dir, expected = {}) {
  const markerPath = path.join(dir, OWNERSHIP_MARKER);
  const stat = lstatSafe(markerPath);
  if (!stat) return null;
  if (stat.isSymbolicLink() || !stat.isFile()) throw new Error(`Invalid ownership marker: ${markerPath}`);
  let marker;
  try {
    marker = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
  } catch (error) {
    throw new Error(`Invalid ownership marker ${markerPath}: ${error.message}`);
  }
  if (!marker || marker.schemaVersion !== 1 || typeof marker.kind !== 'string') {
    throw new Error(`Invalid ownership marker format: ${markerPath}`);
  }
  if (expected.kind && marker.kind !== expected.kind) throw new Error(`Ownership marker kind mismatch in ${dir}`);
  if (expected.appId !== undefined && marker.appId !== expected.appId) throw new Error(`Ownership marker appId mismatch in ${dir}`);
  if (expected.version !== undefined && marker.version !== expected.version) throw new Error(`Ownership marker version mismatch in ${dir}`);
  return marker;
}

function writeOwnershipMarker(dir, { kind, appId, version }) {
  const files = fs.readdirSync(dir).filter(name => name !== OWNERSHIP_MARKER).sort();
  fs.writeFileSync(path.join(dir, OWNERSHIP_MARKER), JSON.stringify({ schemaVersion: 1, kind, appId, version, files }, null, 2) + '\n');
}

async function inspectOutputDirectory(options) {
  const {
    root, target, kind, appId, inputPath,
    verifyExistingDistribution, expectedQrEntries
  } = options;
  const label = kind === 'qr-images' ? 'QR documentation output directory' : 'Distribution output directory';
  const rootCanonical = fs.realpathSync.native(path.resolve(root));
  const original = path.resolve(root, target);
  const originalStat = lstatSafe(original);
  if (originalStat && originalStat.isSymbolicLink()) {
    throw new Error(`${label} cannot be a symbolic link or junction: ${original}`);
  }
  const canonical = resolveCanonicalPath(original);
  const rootRelative = path.relative(normalizeForCompare(rootCanonical), normalizeForCompare(canonical));
  const insideRoot = rootRelative === '' || (rootRelative !== '..' && !rootRelative.startsWith('..' + path.sep) && !path.isAbsolute(rootRelative));
  if (samePath(canonical, path.parse(canonical).root)) throw new Error(`${label} cannot be a filesystem root`);
  if (samePath(canonical, rootCanonical)) throw new Error(`${label} cannot be the repository root`);
  if (isSameOrInside(rootCanonical, canonical)) throw new Error(`${label} cannot be a parent of the repository root`);

  const defaultQrCanonical = resolveCanonicalPath(path.join(rootCanonical, DEFAULT_QR_DOC_RELATIVE));
  for (const name of PROTECTED_SOURCE_DIRS) {
    const protectedPath = path.join(rootCanonical, name);
    if (!fs.existsSync(protectedPath)) continue;
    const protectedCanonical = fs.realpathSync.native(protectedPath);
    if (isSameOrInside(canonical, protectedCanonical)) {
      if (kind === 'qr-images' && samePath(canonical, defaultQrCanonical)) continue;
      throw new Error(`${label} overlaps protected source directory: ${name}`);
    }
  }
  if (inputPath) {
    const inputCanonical = fs.realpathSync.native(path.resolve(inputPath));
    if (isSameOrInside(inputCanonical, canonical)) {
      throw new Error(`${label} would contain or replace the input archive: ${inputCanonical}`);
    }
    if (samePath(inputCanonical, canonical)) throw new Error(`${label} cannot be the input archive`);
  }
  if (insideRoot && kind === 'qr-images' && !samePath(canonical, defaultQrCanonical)) {
    // Other subdirectories of docs are guarded by the protected-directory check above.
  }

  const stat = lstatSafe(canonical);
  if (!stat) return { path: canonical, root: rootCanonical, state: 'new' };
  if (stat.isSymbolicLink()) throw new Error(`${label} cannot be a symbolic link or junction: ${canonical}`);
  if (!stat.isDirectory()) throw new Error(`${label} exists and is not a directory: ${canonical}`);
  const entries = fs.readdirSync(canonical);
  if (entries.length === 0) return { path: canonical, root: rootCanonical, state: 'empty' };
  const marker = await validateOwnershipMarker(canonical, { kind, appId });
  if (marker) {
    // Older markers had no inventory. Derive it from the previous checksum file
    // or the configured QR names, never from arbitrary files in the directory.
    let names = marker.files;
    if (names === undefined && kind === 'distribution') {
      const sums = path.join(canonical, 'SHA256SUMS.txt');
      if (!lstatSafe(sums)?.isFile()) throw new Error('Missing generated checksum inventory');
      names = ['SHA256SUMS.txt', ...fs.readFileSync(sums, 'utf8').trim().split(/\r?\n/)
        .map(line => line.match(/^[a-f0-9]{64}  (.+)$/)?.[1])];
    }
    if (names === undefined && kind === 'qr-images') names = [...expectedQrEntries.keys()];
    if (!Array.isArray(names)) throw new Error('Invalid generated file inventory');
    const allowed = new Set([...names, OWNERSHIP_MARKER]);
    for (const entry of fs.readdirSync(canonical, { withFileTypes: true })) {
      if (!entry.isFile() || !allowed.has(entry.name)) {
        throw new Error(`Refusing to replace generated directory containing unrelated entry: ${entry.name}`);
      }
    }
    return { path: canonical, root: rootCanonical, state: 'owned', marker };
  }

  if (kind === 'distribution') {
    if (!verifyExistingDistribution) {
      throw new Error(`Refusing to replace non-empty directory that is not an owned distribution output: ${canonical}`);
    }
    try {
      await verifyExistingDistribution(canonical);
    } catch (error) {
      throw new Error(`Refusing to replace non-empty directory that is not an owned or verified generated distribution: ${canonical} (${error.message})`);
    }
    return { path: canonical, root: rootCanonical, state: 'verified' };
  }
  if (kind === 'qr-images') {
    if (!expectedQrEntries) throw new Error(`No expected QR inventory supplied for ${canonical}`);
    for (const entry of fs.readdirSync(canonical, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || !entry.isFile()) {
        throw new Error(`Refusing to replace non-empty QR directory containing unrelated entry: ${entry.name}`);
      }
      const expectedPayload = expectedQrEntries.get(entry.name);
      if (!expectedPayload) {
        throw new Error(`Refusing to replace non-empty QR directory containing unrelated file: ${entry.name}`);
      }
      let decoded;
      try {
        decoded = await decodeQrPng(fs.readFileSync(path.join(canonical, entry.name)));
      } catch (error) {
        throw new Error(`Refusing to replace non-empty QR directory containing invalid QR file ${entry.name}: ${error.message}`);
      }
      if (decoded.data !== expectedPayload) {
        throw new Error(`Refusing to replace non-empty QR directory whose QR payload does not match the expected release: ${entry.name}`);
      }
    }
    return { path: canonical, root: rootCanonical, state: 'verified' };
  }
  throw new Error(`Unknown output directory kind: ${kind}`);
}

async function commitDirectoryReplacements(items, options = {}) {
  const backups = [];
  const installed = [];
  const suffix = `${process.pid}-${Date.now()}`;
  try {
    for (const item of items) {
      const stat = lstatSafe(item.target);
      if (!stat) continue;
      if (stat.isSymbolicLink()) throw new Error(`Refusing to replace symbolic link or junction: ${item.target}`);
      if (!stat.isDirectory()) throw new Error(`Refusing to replace non-directory path: ${item.target}`);
      const backup = `${item.target}.bak-${suffix}`;
      fs.renameSync(item.target, backup);
      backups.push({ target: item.target, backup });
    }
    for (const item of items) {
      if (!fs.existsSync(item.staging)) throw new Error(`Staging directory missing: ${item.staging}`);
      fs.renameSync(item.staging, item.target);
      installed.push(item.target);
    }
    if (options.afterInstall) await options.afterInstall();
  } catch (error) {
    for (const target of installed.reverse()) {
      try { fs.rmSync(target, { recursive: true, force: true }); } catch {}
    }
    for (const { target, backup } of backups.reverse()) {
      try {
        if (fs.existsSync(backup)) {
          if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
          fs.renameSync(backup, target);
        }
      } catch {}
    }
    throw error;
  }
  for (const { backup } of backups) {
    try { fs.rmSync(backup, { recursive: true, force: true }); } catch {}
  }
}

module.exports = {
  OWNERSHIP_MARKER,
  PROTECTED_SOURCE_DIRS,
  lstatSafe,
  samePath,
  isSameOrInside,
  resolveCanonicalPath,
  validateOwnershipMarker,
  writeOwnershipMarker,
  inspectOutputDirectory,
  commitDirectoryReplacements
};
