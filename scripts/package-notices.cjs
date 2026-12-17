const fs = require('node:fs');
const path = require('node:path');
const Zip = require('jszip');
const defaultRoot = path.resolve(__dirname, '..');
const { version } = require('../package.json');

function isIntermediateEntry(name) {
  return name === '.ip-package' || name.startsWith('.ip-package/');
}

function normalizeManifestReference(value) {
  return String(value).replace(/\\/g, '/').replace(/^\.\//, '');
}

async function prepareReleaseArchive(file, root = defaultRoot) {
  if (!file) throw new Error('Missing release archive path');
  const archivePath = path.resolve(root, file);
  if (!fs.existsSync(archivePath)) throw new Error('Release archive not found: ' + archivePath);
  const zip = await Zip.loadAsync(fs.readFileSync(archivePath), { checkCRC32: true });
  if (!zip.file('manifest.json')) throw new Error('Expected multi-device release');

  for (const [from, to] of [
    ['LICENSE', 'LICENSE'],
    ['THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_NOTICES.md'],
    ['LICENSE-NotoSans.txt', 'licenses/LICENSE-NotoSans.txt'],
    ['assets/balance-2/fonts/LICENSE-Roboto.txt', 'licenses/LICENSE-Roboto.txt'],
    ['licenses/Apache-2.0.txt', 'licenses/Apache-2.0.txt'],
    ['licenses/NOTICE-ZML.txt', 'licenses/NOTICE-ZML.txt']
  ]) zip.file(to, fs.readFileSync(path.join(root, from)));

  const manifest = JSON.parse(await zip.file('manifest.json').async('string'));
  const intermediateEntries = Object.keys(zip.files).filter(isIntermediateEntry);
  if (intermediateEntries.length > 0) zip.remove(intermediateEntries);

  let manifestChanged = false;
  if (manifest.bundleInfo && Object.prototype.hasOwnProperty.call(manifest.bundleInfo, 'csc')) {
    const reference = manifest.bundleInfo.csc;
    const normalized = typeof reference === 'string' ? normalizeManifestReference(reference) : '';
    const pointsToIntermediate = typeof reference === 'string' && (
      isIntermediateEntry(reference) ||
      isIntermediateEntry(normalized) ||
      intermediateEntries.includes(reference) ||
      intermediateEntries.includes(normalized)
    );
    if (pointsToIntermediate) {
      delete manifest.bundleInfo.csc;
      manifestChanged = true;
    } else if (typeof reference !== 'string' || (!zip.file(reference) && !zip.file(normalized))) {
      throw new Error('Manifest references missing intermediate file: ' + JSON.stringify(reference));
    }
  }
  if (manifestChanged) zip.file('manifest.json', JSON.stringify(manifest, null, 2) + '\n');

  const bytes = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  fs.writeFileSync(archivePath, bytes);
  return { archivePath, removedEntries: intermediateEntries, manifestChanged };
}

async function main(argv = process.argv.slice(2)) {
  const rootIndex = argv.indexOf('--root');
  let root = defaultRoot;
  if (rootIndex !== -1) {
    if (!argv[rootIndex + 1]) throw new Error('Missing value for --root');
    root = path.resolve(argv[rootIndex + 1]);
    argv.splice(rootIndex, 2);
  }
  const supplied = argv.find(arg => !arg.startsWith('--'));
  let name = supplied ? path.resolve(root, supplied) : null;
  if (!name) {
    const dist = path.join(root, 'dist');
    const candidates = fs.readdirSync(dist).filter(f => f.endsWith('.zab') && f.includes('-' + version + '-'));
    if (candidates.length === 0) throw new Error('No current-version package');
    const sorted = candidates.map(f => path.join(dist, f)).sort((a, b) => fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs);
    name = sorted[sorted.length - 1];
  }
  const result = await prepareReleaseArchive(name, root);
  console.log('Included project and third-party license notices in ' + path.basename(result.archivePath));
  return result;
}

if (require.main === module) {
  main().catch(e => { console.error(e.message || e); process.exitCode = 1; });
}

module.exports = { prepareReleaseArchive, isIntermediateEntry, normalizeManifestReference, main };
