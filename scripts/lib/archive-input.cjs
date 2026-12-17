const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function isFile(file) {
  try {
    return fs.statSync(file).isFile();
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false;
    throw error;
  }
}

function listDistArchives(root, version) {
  const distDir = path.join(path.resolve(root), 'dist');
  if (!fs.existsSync(distDir) || !fs.statSync(distDir).isDirectory()) return [];
  return fs.readdirSync(distDir)
    .filter(name => name.endsWith('.zab') && name.includes(`-${version}-`))
    .map(name => path.join(distDir, name))
    .filter(isFile);
}

// Explicit archive paths are resolved relative to the project root, matching
// build-distribution.cjs. Without an explicit path, distribution input is
// discovered only in dist/ and must be unambiguous.
function resolveDistributionInput(root, version, supplied) {
  const projectRoot = path.resolve(root);
  if (supplied) {
    const resolved = path.resolve(projectRoot, supplied);
    if (!isFile(resolved)) throw new Error(`Distribution input archive not found: ${resolved}`);
    return resolved;
  }
  const candidates = listDistArchives(projectRoot, version);
  if (candidates.length === 0) {
    throw new Error(`No completed multi-device .zab archive found for version ${version} in dist/. Run npm run build or pass --input <archive>.`);
  }
  if (candidates.length > 1) {
    throw new Error(`Ambiguous distribution input for version ${version} in dist/: ${candidates.map(file => path.basename(file)).join(', ')}. Pass --input explicitly.`);
  }
  return candidates[0];
}

// Explicit archive paths are resolved relative to the project root. Without an
// explicit path, preserve the existing verify/preview behavior of choosing the
// newest matching package in dist/.
function resolveVerifyArchive(root, version, supplied) {
  const projectRoot = path.resolve(root);
  if (supplied) {
    const resolved = path.resolve(projectRoot, supplied);
    if (!isFile(resolved)) throw new Error(`Package archive not found: ${resolved}`);
    return resolved;
  }
  const candidates = listDistArchives(projectRoot, version);
  if (candidates.length === 0) throw new Error(`No build package for ${version}`);
  const withTimes = candidates.map(file => ({ file, mtimeMs: fs.statSync(file).mtimeMs }));
  withTimes.sort((a, b) => a.mtimeMs - b.mtimeMs || a.file.localeCompare(b.file));
  return withTimes[withTimes.length - 1].file;
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

module.exports = { listDistArchives, resolveDistributionInput, resolveVerifyArchive, sha256File };
