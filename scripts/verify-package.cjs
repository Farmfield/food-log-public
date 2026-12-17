const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const Zip = require('jszip');
const { resolveVerifyArchive } = require('./lib/archive-input.cjs');
const { validateManifestReferences } = require('./lib/manifest-validation.cjs');

const defaultRoot = path.resolve(__dirname, '..');

function loadContext(root) {
  const config = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const matrix = JSON.parse(fs.readFileSync(path.join(root, 'device-support.json'), 'utf8'));
  const expected = matrix.models.flatMap(m => m.sources);
  const models = new Map(matrix.models.flatMap(m => m.sources.map(id => [id, m])));
  return { root, config, pkg, matrix, expected, models };
}

function verifySource(context, options = {}) {
  const requirePreparedAssets = options.requirePreparedAssets !== false;
  const { root, config, pkg, matrix, expected, models } = context;
  assert.equal(config.app.version.name, pkg.version);
  assert.equal(config.app.appId, 20016);
  assert.equal(config.app.appName, 'Food Log');
  for (const locale of Object.values(config.i18n)) assert.equal(locale.appName, 'Food Log');
  const configured = Object.values(config.targets).flatMap(t => t.platforms.map(p => p.deviceSource));
  assert.equal(new Set(configured).size, configured.length, 'Duplicate source');
  assert.deepEqual([...configured].sort((a, b) => a - b), [...expected].sort((a, b) => a - b));
  for (const [name, target] of Object.entries(config.targets)) {
    const selected = target.platforms.map(p => models.get(p.deviceSource));
    assert.ok(selected.every(m => m.width === selected[0].width && m.secondaryWidget === selected[0].secondaryWidget));
    assert.equal(!!target.module['secondary-widget'], selected[0].secondaryWidget);
    if (requirePreparedAssets) {
      for (let i = 0; i <= 100; i++) assert.ok(fs.existsSync(path.join(root, 'assets', name, 'home-rings', i + '.png')));
    }
  }
  return { version: pkg.version, modelFamilies: matrix.models.length, deviceSources: expected.length };
}

async function verifyDevice(context, device, platforms) {
  const { config, models } = context;
  const c = JSON.parse(await device.file('app.json').async('string'));
  assert.equal(c.app.appId, 20016); assert.deepEqual(c.app.version, config.app.version);
  assert.equal(c.app.appName, 'Food Log', 'Incorrect installed app name');
  for (const locale of Object.values(c.i18n || {})) assert.equal(locale.appName, 'Food Log', 'Incorrect localized app name');

  const selected = platforms.map(p => models.get(p.deviceSource));
  assert.ok(selected.every(Boolean), 'Unknown packaged source');
  assert.equal(c.designWidth, selected[0].width);
  const secondary = selected[0].secondaryWidget;
  assert.ok(selected.every(m => m.secondaryWidget === secondary), 'Mixed widget capabilities in device package');
  assert.equal(!!c.module['secondary-widget'], secondary, 'Incorrect secondary-widget registration');
  for (const f of ['page/index.js', 'page/food.js', 'app-widget/index.js', 'assets/back-arrow.png', 'assets/fonts/NotoSans-Regular.ttf', 'assets/fonts/card-bold.ttf']) assert.ok(device.file(f), 'Missing ' + f);
  if (secondary) assert.ok(device.file('secondary-widget/index.js'));
  else assert.ok(!device.file('secondary-widget/index.js'), 'Unsupported widget bundled');
  for (let i = 0; i <= 100; i++) assert.ok(device.file('assets/home-rings/' + i + '.png'), 'Missing summary ring ' + i);
  for (const name of ['food', 'flame', 'exercise']) assert.ok(device.file('assets/home-' + name + '.png'));
  for (const color of ['00b8ed', 'a570f6', 'ffad43']) for (let i = 0; i <= 100; i++) assert.ok(device.file('assets/rings/' + color + '-' + i + '.png'));
  const food = await device.file('page/food.js').async('string'); assert.ok(food.includes('home-rings/')); assert.ok(food.includes('food.today'));
  const home = await device.file('page/index.js').async('string'); assert.ok(home.includes('page/food') && !home.includes('1139582')); assert.ok(!/\.strokeCircle\(|\.strokeArc\(/.test(food));
  const card = await device.file('app-widget/index.js').async('string'); assert.ok(card.includes('dailyEnergy') && card.includes('Cached today'), 'Missing summary quick card');
  const bytes = await device.file('assets/home-rings/0.png').async('nodebuffer');
  const width = bytes[0] === 137 ? bytes.readUInt32BE(16) : bytes.readUInt16LE(14);
  const expectedWidth = Math.ceil(152 * selected[0].width / 480);
  assert.ok(Math.abs(width - expectedWidth) <= 1, 'Incorrect resized ring: ' + width + ' expected ' + expectedWidth);
}

async function verifyPackageFile({ root = defaultRoot, supplied, preview = false, source = false } = {}) {
  const projectRoot = path.resolve(root);
  const context = loadContext(projectRoot);
  const sourceInfo = verifySource(context, { requirePreparedAssets: source || preview });
  if (source) return { ...sourceInfo, preview: false, archive: null, count: 0 };
  const { config, pkg, expected, matrix, models } = context;
  const filePath = resolveVerifyArchive(projectRoot, pkg.version, supplied);
  const outer = await Zip.loadAsync(fs.readFileSync(filePath), { checkCRC32: true });
  let count = 0;
  if (outer.file('manifest.json')) {
    if (!preview) for (const notice of ['LICENSE', 'THIRD_PARTY_NOTICES.md', 'licenses/LICENSE-NotoSans.txt', 'licenses/LICENSE-Roboto.txt', 'licenses/Apache-2.0.txt', 'licenses/NOTICE-ZML.txt']) assert.ok(outer.file(notice), 'Missing release license ' + notice);
    const manifest = JSON.parse(await outer.file('manifest.json').async('string'));
    validateManifestReferences(outer, manifest);
    const actual = manifest.zpks.flatMap(v => v.platforms.map(p => p.deviceSource));
    assert.equal(new Set(actual).size, actual.length, 'Duplicate packaged sources');
    if (!preview) assert.deepEqual([...actual].sort((a, b) => a - b), [...expected].sort((a, b) => a - b), 'Packager dropped device sources');
    else assert.ok(actual.length > 0 && actual.every(id => models.has(id)));
    for (const zpk of manifest.zpks) {
      assert.deepEqual(zpk.version, config.app.version);
      const bytes = await outer.file(zpk.name).async('nodebuffer');
      assert.equal(crypto.createHash('md5').update(bytes).digest('hex'), zpk.md5, 'Device manifest hash mismatch');
      const bundle = await Zip.loadAsync(bytes, { checkCRC32: true }); assert.ok(bundle.file('app-side.zip'));
      await verifyDevice(context, await Zip.loadAsync(await bundle.file('device.zip').async('nodebuffer'), { checkCRC32: true }), zpk.platforms); count++;
    }
  } else {
    assert.ok(preview, 'Full release must include a device manifest');
    assert.ok(outer.file('app-side.zip'));
    const device = await Zip.loadAsync(await outer.file('device.zip').async('nodebuffer'), { checkCRC32: true });
    const c = JSON.parse(await device.file('app.json').async('string')); await verifyDevice(context, device, c.platforms); count = 1;
  }
  return {
    ...sourceInfo,
    preview,
    archive: filePath,
    size: fs.statSync(filePath).size,
    count,
    message: 'Verified ' + (preview ? 'preview' : 'multi-device release') + ': ' + pkg.version + ', ' + fs.statSync(filePath).size + ' bytes, ' + count + ' device bundles; routes, quick cards, widgets and resized assets intact.'
  };
}

async function main(argv = process.argv.slice(2)) {
  const rootIndex = argv.indexOf('--root');
  let root = defaultRoot;
  if (rootIndex !== -1) {
    if (!argv[rootIndex + 1]) throw new Error('Missing value for --root');
    root = path.resolve(argv[rootIndex + 1]);
    argv.splice(rootIndex, 2);
  }
  const source = argv.includes('--source');
  const preview = argv.includes('--preview');
  const supplied = argv.find(a => !a.startsWith('--'));
  const result = await verifyPackageFile({ root, supplied, preview, source });
  if (source) console.log('Verified source: ' + result.version + ', ' + result.modelFamilies + ' model families / ' + result.deviceSources + ' device sources.');
  else console.log(result.message);
  return result;
}

if (require.main === module) {
  main().catch(e => { console.error(e.stack); process.exitCode = 1; });
}

module.exports = { loadContext, verifySource, verifyDevice, verifyPackageFile, resolveVerifyArchive, main };
