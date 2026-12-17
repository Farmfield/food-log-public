import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Zip = require('jszip');
const distribution = require('../scripts/lib/distribution.cjs');
const { renderQrPng, decodeQrPng } = require('../scripts/lib/qr.cjs');

const repositoryRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const VERSION = { name: '1.2.3', code: 42 };
const APP_ID = 20016;
const APP_NAME = 'Food Log';

function baseProjectConfig() {
  const appSideModule = { path: 'app-side/index' };
  const pages = { pages: ['page/index', 'page/food'] };
  const appConfig = {
    configVersion: 'v3',
    app: { appId: APP_ID, appName: APP_NAME, appType: 'app', version: VERSION, icon: 'icon.png', vender: 'Farmfield' },
    runtime: { apiVersion: { minVersion: '3.0.0', target: '3.0.0', compatible: '3.0.0' } },
    targets: {
      'model-a': {
        designWidth: 480,
        module: {
          page: pages,
          'app-side': appSideModule,
          'app-widget': { widgets: [{ path: 'app-widget/index', name: APP_NAME, runtime: { type: 'js' } }] },
          'secondary-widget': { widgets: [{ path: 'secondary-widget/index', name: APP_NAME, runtime: { type: 'js' }, i18n: { 'en-US': { name: APP_NAME } } }] },
          setting: { path: 'setting/index' }
        },
        platforms: [{ name: 'Model A', deviceSource: 100 }, { name: 'Model A', deviceSource: 101 }]
      },
      'model-b-model-c': {
        designWidth: 466,
        module: {
          page: pages,
          'app-side': appSideModule,
          'app-widget': { widgets: [{ path: 'app-widget/index', name: APP_NAME, runtime: { type: 'js' } }] },
          setting: { path: 'setting/index' }
        },
        platforms: [{ name: 'Model B', deviceSource: 200 }, { name: 'Model C', deviceSource: 300 }]
      }
    },
    i18n: { 'en-US': { appName: APP_NAME } },
    defaultLanguage: 'en-US'
  };
  const deviceSupport = {
    checked: '2026-12-17',
    models: [
      { name: 'Model A', width: 480, secondaryWidget: true, sources: [100, 101] },
      { name: 'Model B', width: 466, secondaryWidget: false, sources: [200] },
      { name: 'Model C', width: 466, secondaryWidget: false, sources: [300] }
    ]
  };
  return { appConfig, deviceSupport, packageJson: { name: 'fixture', version: VERSION.name, type: 'module' } };
}

function writeFile(root, relative, content) {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

async function writeBaseProject(root, project = baseProjectConfig()) {
  writeFile(root, 'app.json', JSON.stringify(project.appConfig, null, 2));
  writeFile(root, 'package.json', JSON.stringify(project.packageJson, null, 2));
  writeFile(root, 'device-support.json', JSON.stringify(project.deviceSupport, null, 2));
  writeFile(root, 'README.md', `# Fixture\n\n${distribution.README_BEGIN}\nold\n${distribution.README_END}\n`);
  writeFile(root, 'LICENSE', 'MIT fixture license\n');
  writeFile(root, 'THIRD_PARTY_NOTICES.md', 'Fixture third-party notices\n');
  writeFile(root, 'LICENSE-NotoSans.txt', 'Fixture OFL\n');
  writeFile(root, 'assets/balance-2/fonts/LICENSE-Roboto.txt', 'Fixture Apache 2.0\n');
  writeFile(root, 'licenses/Apache-2.0.txt', 'Fixture Apache 2.0 text\n');
  writeFile(root, 'licenses/NOTICE-ZML.txt', 'Fixture ZML notice\n');
  writeFile(root, 'COMPATIBILITY.md', '# Fixture compatibility\n');
}

function pngHeader(width) {
  const buffer = Buffer.alloc(24);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(buffer, 0);
  buffer.writeUInt32BE(width, 16);
  return buffer;
}

const ringCache = new Map();
function deviceAssets(width, secondaryWidget) {
  const key = `${width}:${secondaryWidget}`;
  if (ringCache.has(key)) return ringCache.get(key);
  const files = new Map();
  files.set('app.js', Buffer.from('// app entry\n'));
  files.set('page/index.js', Buffer.from('// page/food route\n'));
  files.set('page/food.js', Buffer.from('// home-rings/ and food.today\n'));
  files.set('app-widget/index.js', Buffer.from('// dailyEnergy Cached today\n'));
  if (secondaryWidget) files.set('secondary-widget/index.js', Buffer.from('// secondary widget\n'));
  for (const name of ['assets/back-arrow.png', 'assets/home-food.png', 'assets/home-flame.png', 'assets/home-exercise.png']) {
    files.set(name, Buffer.from([1, 2, 3]));
  }
  files.set('assets/fonts/NotoSans-Regular.ttf', Buffer.from('font'));
  files.set('assets/fonts/card-bold.ttf', Buffer.from('font'));
  files.set('assets/home-rings/0.png', pngHeader(Math.ceil(152 * width / 480)));
  for (let i = 1; i <= 100; i++) files.set(`assets/home-rings/${i}.png`, Buffer.from([i & 255]));
  for (const color of ['00b8ed', 'a570f6', 'ffad43']) {
    for (let i = 0; i <= 100; i++) files.set(`assets/rings/${color}-${i}.png`, Buffer.from([i & 255]));
  }
  ringCache.set(key, files);
  return files;
}

async function buildDeviceZip(options = {}) {
  const appId = options.deviceAppId ?? options.appId ?? APP_ID;
  const appName = options.deviceAppName ?? options.appName ?? APP_NAME;
  const version = options.version ?? VERSION;
  const localizedName = options.localizedName ?? appName;
  const sources = options.sources;
  const secondaryWidget = Boolean(options.secondaryWidget);
  const module = {
    page: { pages: ['page/index', 'page/food'] },
    'app-side': { path: 'app-side/index' },
    'app-widget': { widgets: [{ name: appName, runtime: { type: 'js' } }] },
    setting: { path: 'setting/index' }
  };
  if (secondaryWidget) module['secondary-widget'] = { widgets: [{ name: appName, i18n: { 'en-US': { name: appName } } }] };
  const i18n = { 'en-US': { appName: localizedName, 'app-widget': { widgets: [{ name: localizedName }] } } };
  if (secondaryWidget) i18n['en-US']['secondary-widget'] = { widgets: [{ name: localizedName }] };
  const appJson = {
    app: { appId, appName, appType: 'app', version: { name: version.name, code: version.code } },
    designWidth: options.width,
    platforms: sources.map(deviceSource => ({ deviceSource })),
    module,
    i18n
  };
  const zip = new Zip();
  zip.file('app.json', JSON.stringify(appJson));
  for (const [name, data] of deviceAssets(options.width, secondaryWidget)) zip.file(name, data);
  if (options.deviceExtraFiles) {
    for (const [name, data] of Object.entries(options.deviceExtraFiles)) zip.file(name, data);
  }
  return zip.generateAsync({ type: 'nodebuffer' });
}

async function buildAppSideZip(options = {}) {
  const appId = options.appSideAppId ?? options.appId ?? APP_ID;
  const appName = options.appSideAppName ?? options.appName ?? APP_NAME;
  const version = options.version ?? VERSION;
  const appJson = {
    configVersion: 'v2',
    app: { appId, appName, appType: 'app', version: { name: version.name, code: version.code } },
    runtime: { apiVersion: { minVersion: '3.0.0', target: '3.0.0', compatible: '3.0.0' } }
  };
  const zip = new Zip();
  zip.file('app.json', JSON.stringify(appJson));
  zip.file('app-side.js', options.appSideContent ?? '// app side service\n');
  if (options.includeSetting !== false) zip.file('setting.js', options.settingContent ?? '// setting page\n');
  if (options.extraAppSideFiles) {
    for (const [name, data] of Object.entries(options.extraAppSideFiles)) zip.file(name, data);
  }
  return zip.generateAsync({ type: 'nodebuffer' });
}

async function buildZpk(options = {}) {
  const deviceZip = options.deviceZipOverride ?? await buildDeviceZip({ ...options, ...(options.device || {}) });
  const appSideZip = options.appSideZipOverride ?? await buildAppSideZip({ ...options, ...(options.appSide || {}) });
  const zip = new Zip();
  if (options.includeDevice !== false) zip.file('device.zip', deviceZip);
  if (options.includeAppSide !== false) zip.file('app-side.zip', appSideZip);
  if (options.extraBundleFiles) {
    for (const [name, data] of Object.entries(options.extraBundleFiles)) zip.file(name, data);
  }
  return zip.generateAsync({ type: 'nodebuffer' });
}

async function createArchive(archivePath, options = {}) {
  const zpkA = options.zpkA ?? await buildZpk({ sources: [100, 101], width: 480, secondaryWidget: true, ...(options.bundleA || {}) });
  const zpkB = options.zpkB ?? await buildZpk({ sources: [200, 300], width: 466, secondaryWidget: false, ...(options.bundleB || {}) });
  const manifest = {
    configVersion: 'v3',
    zpks: [
      {
        name: 'aaa.zpk',
        version: options.zpkAVersion ?? VERSION,
        appType: 'app',
        platforms: [100, 101].map(deviceSource => ({ deviceSource })),
        md5: options.zpkAMd5 ?? distribution.md5(zpkA)
      },
      {
        name: 'bbb.zpk',
        version: VERSION,
        appType: 'app',
        platforms: [200, 300].map(deviceSource => ({ deviceSource })),
        md5: distribution.md5(zpkB)
      }
    ]
  };
  const zab = new Zip();
  zab.file('aaa.zpk', zpkA);
  zab.file('bbb.zpk', zpkB);
  zab.file('manifest.json', JSON.stringify(manifest));
  const notices = {
    LICENSE: 'MIT fixture license\n',
    'THIRD_PARTY_NOTICES.md': 'Fixture third-party notices\n',
    'licenses/LICENSE-NotoSans.txt': 'Fixture OFL\n',
    'licenses/LICENSE-Roboto.txt': 'Fixture Apache 2.0\n',
    'licenses/Apache-2.0.txt': 'Fixture Apache 2.0 text\n',
    'licenses/NOTICE-ZML.txt': 'Fixture ZML notice\n'
  };
  for (const [name, content] of Object.entries(notices)) zab.file(name, content);
  if (options.extraArchiveFiles) {
    for (const [name, content] of Object.entries(options.extraArchiveFiles)) zab.file(name, content);
  }
  fs.mkdirSync(path.dirname(archivePath), { recursive: true });
  fs.writeFileSync(archivePath, await zab.generateAsync({ type: 'nodebuffer' }));
  return { zpkA, zpkB };
}

async function makeProject(t, archiveOptions = {}, project = baseProjectConfig()) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'food-log-distribution-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  await writeBaseProject(root, project);
  const archivePath = path.join(root, 'input.zab');
  const archive = await createArchive(archivePath, archiveOptions);
  return { root, archivePath, archive };
}

const buildOptions = (root, archivePath) => ({
  root,
  input: archivePath,
  outDir: path.join(root, 'out'),
  qrDocDir: path.join(root, 'qr-docs'),
  generatedAt: '2026-12-17T00:00:00.000Z'
});

test('QR payload generation and decoding round-trips zpkd1:// installation URLs', async () => {
  const payload = 'zpkd1://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-balance-2.zip';
  const png = await renderQrPng(payload);
  const decoded = await decodeQrPng(png);
  assert.equal(decoded.data, payload);
  assert.ok(decoded.width >= 300 && decoded.height >= 300);
  await assert.rejects(() => decodeQrPng(Buffer.from('not an image')), /unsupported image|Input buffer/i);
});

test('real project configuration matches all watch families and all six Balance 2 sources', () => {
  const project = distribution.loadProject(repositoryRoot);
  const validated = distribution.validateProject(project.appConfig, project.packageJson, project.deviceSupport);
  assert.equal(project.deviceSupport.models.length, 22);
  assert.equal(validated.expectedSources.length, 72);
  const balance2 = project.deviceSupport.models.find(model => model.name === 'Balance 2');
  assert.deepEqual(balance2.sources, [9568512, 9568513, 9568515, 9572608, 9572609, 9572611]);
  const manifest = {
    zpks: project.deviceSupport.models.map((model, index) => ({
      name: `bundle-${index}.zpk`,
      version: project.appConfig.app.version,
      appType: project.appConfig.app.appType,
      md5: '0'.repeat(32),
      platforms: model.sources.map(deviceSource => ({ deviceSource }))
    }))
  };
  const plan = distribution.buildPackagePlan({ ...project, manifest });
  assert.equal(plan.packages.length, project.deviceSupport.models.length);
  assert.equal(plan.packages.reduce((sum, pkg) => sum + pkg.deviceSources.length, 0), 72);
  assert.deepEqual(
    [...new Set(plan.packages.flatMap(pkg => pkg.modelNames))].sort(),
    project.deviceSupport.models.map(model => model.name).sort()
  );
  const balance2Package = plan.packages.find(pkg => pkg.deviceSources.includes(9568512));
  assert.equal(balance2Package.id, 'balance-2');
  assert.equal(balance2Package.filename, 'food-log-balance-2.zip');
  assert.deepEqual(balance2Package.deviceSources, [9568512, 9568513, 9568515, 9572608, 9572609, 9572611]);
  assert.deepEqual(balance2Package.models, ['Amazfit Balance 2']);
});

test('distribution extracts unchanged device packages, generates QR images, manifest and checksums', async t => {
  const { root, archivePath, archive } = await makeProject(t);
  const result = await distribution.buildDistribution(buildOptions(root, archivePath));
  const { distribution: manifest, outDir } = result;
  assert.deepEqual(archive.zpkA, fs.readFileSync(path.join(outDir, 'food-log-model-a.zip')));
  assert.deepEqual(archive.zpkB, fs.readFileSync(path.join(outDir, 'food-log-model-b-model-c.zip')));
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.appId, APP_ID);
  assert.equal(manifest.appName, APP_NAME);
  assert.equal(manifest.version, VERSION.name);
  assert.equal(manifest.versionCode, VERSION.code);
  assert.equal(manifest.releaseTag, 'v1.2.3');
  assert.equal(manifest.packages.length, 2);
  const modelA = manifest.packages.find(pkg => pkg.id === 'model-a');
  const shared = manifest.packages.find(pkg => pkg.id === 'model-b-model-c');
  assert.deepEqual(modelA.models, ['Amazfit Model A']);
  assert.deepEqual(modelA.deviceSources, [100, 101]);
  assert.deepEqual(shared.models, ['Amazfit Model B', 'Amazfit Model C']);
  assert.deepEqual(shared.deviceSources, [200, 300]);
  assert.equal(modelA.filename, 'food-log-model-a.zip');
  assert.equal(modelA.qrFilename, 'food-log-model-a-qr.png');
  assert.equal(modelA.downloadUrl, 'https://github.com/Farmfield/food-log-public/releases/download/v1.2.3/food-log-model-a.zip');
  assert.equal(modelA.installUrl, 'zpkd1://github.com/Farmfield/food-log-public/releases/download/v1.2.3/food-log-model-a.zip');
  assert.equal(modelA.size, archive.zpkA.length);
  assert.equal(modelA.sha256, distribution.sha256(archive.zpkA));
  assert.equal((await decodeQrPng(fs.readFileSync(path.join(outDir, modelA.qrFilename)))).data, modelA.installUrl);
  assert.equal((await decodeQrPng(fs.readFileSync(path.join(root, 'qr-docs', modelA.qrFilename)))).data, modelA.installUrl);
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.ok(readme.includes('docs/install-qr/food-log-model-a-qr.png'));
  assert.ok(readme.includes('docs/install-qr/food-log-model-b-model-c-qr.png'));
  const sums = fs.readFileSync(path.join(outDir, 'SHA256SUMS.txt'), 'utf8');
  assert.ok(sums.includes(`${modelA.sha256}  ${modelA.filename}`));
  const verified = await distribution.verifyDistribution({ root, dir: outDir });
  assert.equal(verified.distribution.packages.length, 2);
});

test('missing, duplicate and unknown deviceSource mappings are rejected', () => {
  const project = baseProjectConfig();
  const manifestBase = {
    zpks: [
      { name: 'a.zpk', version: VERSION, appType: 'app', md5: '0'.repeat(32), platforms: [{ deviceSource: 100 }, { deviceSource: 101 }] },
      { name: 'b.zpk', version: VERSION, appType: 'app', md5: '0'.repeat(32), platforms: [{ deviceSource: 200 }, { deviceSource: 300 }] }
    ]
  };
  const build = manifest => distribution.buildPackagePlan({ ...project, manifest });
  assert.throws(() => build({ zpks: [manifestBase.zpks[0]] }), /Missing deviceSource mapping/);
  assert.throws(() => build({
    zpks: [
      { ...manifestBase.zpks[0], platforms: [{ deviceSource: 100 }, { deviceSource: 100 }, { deviceSource: 101 }] },
      manifestBase.zpks[1]
    ]
  }), /Duplicate deviceSource 100/);
  assert.throws(() => build({
    zpks: [
      manifestBase.zpks[0],
      { ...manifestBase.zpks[1], platforms: [{ deviceSource: 100 }, { deviceSource: 200 }, { deviceSource: 300 }] }
    ]
  }), /Duplicate deviceSource 100 across device bundles/);
  assert.throws(() => build({
    zpks: [
      { ...manifestBase.zpks[0], platforms: [{ deviceSource: 100 }, { deviceSource: 101 }, { deviceSource: 999 }] },
      manifestBase.zpks[1]
    ]
  }), /Unknown deviceSource 999/);
});

test('distribution filename collisions are rejected instead of overwriting a package', () => {
  const appConfig = {
    configVersion: 'v3',
    app: { appId: APP_ID, appName: APP_NAME, appType: 'app', version: VERSION },
    i18n: { 'en-US': { appName: APP_NAME } },
    targets: {
      x: { designWidth: 480, module: { 'app-widget': { widgets: [] } }, platforms: [{ deviceSource: 100 }] },
      y: { designWidth: 480, module: { 'app-widget': { widgets: [] } }, platforms: [{ deviceSource: 200 }] }
    }
  };
  const deviceSupport = {
    models: [
      { name: 'Model X', width: 480, secondaryWidget: false, sources: [100] },
      { name: 'Model-X', width: 480, secondaryWidget: false, sources: [200] }
    ]
  };
  const manifest = {
    zpks: [
      { name: 'x.zpk', version: VERSION, appType: 'app', md5: '0'.repeat(32), platforms: [{ deviceSource: 100 }] },
      { name: 'y.zpk', version: VERSION, appType: 'app', md5: '0'.repeat(32), platforms: [{ deviceSource: 200 }] }
    ]
  };
  assert.throws(() => distribution.buildPackagePlan({ appConfig, packageJson: { version: VERSION.name }, deviceSupport, manifest }), /filename collision/i);
});

test('missing device.zip, app-side.zip and setting.js are rejected', async t => {
  for (const [archiveOptions, pattern] of [
    [{ bundleA: { includeDevice: false } }, /Missing device\.zip/],
    [{ bundleA: { includeAppSide: false } }, /Missing app-side\.zip/],
    [{ bundleA: { includeSetting: false } }, /Missing setting\.js/]
  ]) {
    const { root, archivePath } = await makeProject(t, archiveOptions);
    await assert.rejects(() => distribution.buildDistribution(buildOptions(root, archivePath)), pattern);
  }
});

test('invalid nested archives are rejected', async t => {
  for (const archiveOptions of [
    { bundleA: { deviceZipOverride: Buffer.from('not a device zip') } },
    { bundleA: { appSideZipOverride: Buffer.from('not a side zip') } }
  ]) {
    const { root, archivePath } = await makeProject(t, archiveOptions);
    await assert.rejects(() => distribution.buildDistribution(buildOptions(root, archivePath)), /Invalid or corrupted ZIP archive/);
  }
});

test('invalid manifest MD5 and tampered package checksums are rejected', async t => {
  {
    const { root, archivePath } = await makeProject(t, { zpkAMd5: '0'.repeat(32) });
    await assert.rejects(() => distribution.buildDistribution(buildOptions(root, archivePath)), /MD5 mismatch/);
  }
  {
    const { root, archivePath } = await makeProject(t);
    const result = await distribution.buildDistribution(buildOptions(root, archivePath));
    const packagePath = path.join(result.outDir, 'food-log-model-a.zip');
    const bytes = fs.readFileSync(packagePath);
    bytes[0] ^= 0xff;
    fs.writeFileSync(packagePath, bytes);
    await assert.rejects(() => distribution.verifyDistribution({ root, dir: result.outDir }), /SHA-256 mismatch/);
  }
});

test('incorrect application IDs, versions, installed names and localized names are rejected', async t => {
  const cases = [
    [{ bundleA: { deviceAppId: 99999 } }, /Incorrect application ID/],
    [{ bundleA: { appSideAppId: 99999 } }, /Incorrect application ID/],
    [{ bundleA: { device: { version: { name: '9.9.9', code: VERSION.code } } } }, /Incorrect version name/],
    [{ bundleA: { device: { version: { name: VERSION.name, code: 99 } } } }, /Incorrect version code/],
    [{ bundleA: { deviceAppName: 'Food Logger' } }, /Incorrect installed application name/],
    [{ bundleA: { localizedName: 'Wrong Localized Name' } }, /Incorrect localized application name/],
    [{ zpkAVersion: { name: '9.9.9', code: VERSION.code } }, /Incorrect version name/]
  ];
  for (const [archiveOptions, pattern] of cases) {
    const { root, archivePath } = await makeProject(t, archiveOptions);
    await assert.rejects(() => distribution.buildDistribution(buildOptions(root, archivePath)), pattern);
  }
});

test('package credential and forbidden-file checks reject personal pairing tokens', async t => {
  {
    const { root, archivePath } = await makeProject(t, {
      bundleA: { settingContent: 'const bridgeToken = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";\n' }
    });
    await assert.rejects(() => distribution.buildDistribution(buildOptions(root, archivePath)), /Embedded credential or forbidden file/);
  }
  {
    const { root, archivePath } = await makeProject(t, {
      bundleA: { extraAppSideFiles: { 'helper-config.js': 'export const HELPER_TOKEN = "secret";\n' } }
    });
    await assert.rejects(() => distribution.buildDistribution(buildOptions(root, archivePath)), /forbidden/i);
  }
});

test('downloaded release asset integrity is verified through redirects', async t => {
  const packageBytes = await buildZpk({ sources: [100, 101], width: 480, secondaryWidget: true });
  const server = http.createServer((request, response) => {
    if (request.url === '/redirect') {
      response.writeHead(302, { Location: '/package.zip' });
      response.end();
    } else if (request.url === '/package.zip') {
      response.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': packageBytes.length });
      response.end(packageBytes);
    } else {
      response.writeHead(404);
      response.end();
    }
  });
  t.after(() => server.close());
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const entry = {
    id: 'model-a',
    filename: 'food-log-model-a.zip',
    downloadUrl: `http://127.0.0.1:${port}/redirect`,
    size: packageBytes.length,
    sha256: distribution.sha256(packageBytes)
  };
  const result = await distribution.verifyRemotePackage(entry);
  assert.equal(result.status, 200);
  assert.equal(result.redirects, 1);
  assert.equal(result.size, packageBytes.length);
  assert.equal(result.sha256, entry.sha256);
  await assert.rejects(() => distribution.verifyRemotePackage({ ...entry, sha256: '0'.repeat(64) }), /SHA-256 mismatch/);
});
