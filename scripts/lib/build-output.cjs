const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function snapshotDistZabs(root) {
  const dist = path.join(path.resolve(root), 'dist');
  const snapshot = new Map();
  if (!fs.existsSync(dist)) return snapshot;
  for (const name of fs.readdirSync(dist)) {
    if (!name.endsWith('.zab')) continue;
    const file = path.join(dist, name);
    const stat = fs.statSync(file);
    if (stat.isFile()) snapshot.set(name, { size: stat.size, mtimeMs: stat.mtimeMs });
  }
  return snapshot;
}

function selectBuiltArchive(root, version, before) {
  const dist = path.join(path.resolve(root), 'dist');
  const after = snapshotDistZabs(root);
  const changed = [];
  for (const [name, info] of after) {
    const previous = before.get(name);
    if (!previous || previous.size !== info.size || previous.mtimeMs !== info.mtimeMs) {
      if (name.includes(`-${version}-`)) changed.push(name);
    }
  }
  if (changed.length === 0) throw new Error(`Build did not produce a new .zab archive for version ${version} in dist/`);
  if (changed.length > 1) throw new Error(`Build produced multiple candidate archives for version ${version}: ${changed.join(', ')}`);
  return path.join(dist, changed[0]);
}

function writeBuildRecord(root, record) {
  const dist = path.join(path.resolve(root), 'dist');
  fs.mkdirSync(dist, { recursive: true });
  const file = path.join(dist, 'last-build.json');
  fs.writeFileSync(file, JSON.stringify(record, null, 2) + '\n');
  return file;
}

function readBuildRecord(root, expectedVersion) {
  const file = path.join(path.resolve(root), 'dist', 'last-build.json');
  if (!fs.existsSync(file)) throw new Error(`No build record found at ${file}. Run npm run build first.`);
  const record = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!record || typeof record.archive !== 'string' || !path.isAbsolute(record.archive)) {
    throw new Error(`Invalid build record in ${file}`);
  }
  if (expectedVersion && record.version !== expectedVersion) {
    throw new Error(`Build record version ${record.version} does not match expected version ${expectedVersion}`);
  }
  if (!fs.existsSync(record.archive) || !fs.statSync(record.archive).isFile()) {
    throw new Error(`Archive recorded by build not found: ${record.archive}`);
  }
  const digest = crypto.createHash('sha256').update(fs.readFileSync(record.archive)).digest('hex');
  if (record.sha256 && digest !== record.sha256) throw new Error(`Build archive changed after build: ${record.archive}`);
  return { ...record, sha256: digest, size: fs.statSync(record.archive).size };
}

module.exports = { snapshotDistZabs, selectBuiltArchive, writeBuildRecord, readBuildRecord };
