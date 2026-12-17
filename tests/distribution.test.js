import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Zip = require('jszip');
const distribution = require('../scripts/lib/distribution.cjs');
const { renderQrPng, decodeQrPng } = require('../scripts/lib/qr.cjs');
const verifyPackage = require('../scripts/verify-package.cjs');
const packageNotices = require('../scripts/package-notices.cjs');
const archiveInput = require('../scripts/lib/archive-input.cjs');
const safeOutput = require('../scripts/lib/safe-output.cjs');
const buildOutput = require('../scripts/lib/build-output.cjs');
const remoteVerification = require('../scripts/lib/remote-verification.cjs');
const releaseTag = require('../scripts/lib/release-tag.cjs');
const releasePublishing = require('../scripts/lib/release-publishing.cjs');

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

async function ensureSourceAssets(root, project = baseProjectConfig()) {
  for (const name of Object.keys(project.appConfig.targets)) {
    for (let i = 0; i <= 100; i++) writeFile(root, `assets/${name}/home-rings/${i}.png`, Buffer.from([0]));
  }
}

test('verify-package resolves explicit absolute, repository-relative and Actions release-input paths', async t => {
  const { root, archivePath } = await makeProject(t);
  await ensureSourceAssets(root);
  const absolute = await verifyPackage.verifyPackageFile({ root, supplied: archivePath });
  assert.equal(absolute.archive, path.resolve(archivePath));
  const relative = await verifyPackage.verifyPackageFile({ root, supplied: 'input.zab' });
  assert.equal(relative.archive, path.resolve(archivePath));

  const releaseInput = path.join(root, 'release-input');
  fs.mkdirSync(releaseInput, { recursive: true });
  const actionsArchive = path.join(releaseInput, 'Food-Log-1.2.3-round-watches.zab');
  fs.copyFileSync(archivePath, actionsArchive);
  const actionsAbsolute = await verifyPackage.verifyPackageFile({ root, supplied: actionsArchive });
  assert.equal(actionsAbsolute.archive, path.resolve(actionsArchive));
  const actionsRelative = await verifyPackage.verifyPackageFile({ root, supplied: path.join('release-input', 'Food-Log-1.2.3-round-watches.zab') });
  assert.equal(actionsRelative.archive, path.resolve(actionsArchive));
  const cli = spawnSync(process.execPath, [path.join(repositoryRoot, 'scripts/verify-package.cjs'), '--root', root, actionsArchive], { encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /Verified multi-device release/);

  const dist = path.join(root, 'dist');
  fs.mkdirSync(dist, { recursive: true });
  const distArchive = path.join(dist, '20016-Food_Log-1.2.3-20260101000000.zab');
  fs.copyFileSync(archivePath, distArchive);
  const automatic = await verifyPackage.verifyPackageFile({ root });
  assert.equal(automatic.archive, path.resolve(distArchive));

  await assert.rejects(() => verifyPackage.verifyPackageFile({ root, supplied: 'missing.zab' }), /Package archive not found/);
  await assert.rejects(() => verifyPackage.verifyPackageFile({ root, supplied: path.join(root, 'missing-absolute.zab') }), /Package archive not found/);

  const { root: noDistRoot } = await makeProject(t);
  await ensureSourceAssets(noDistRoot);
  await assert.rejects(() => verifyPackage.verifyPackageFile({ root: noDistRoot }), /No build package/);
});

test('package-notices removes .ip-package and its manifest reference while preserving zpks and notices', async t => {
  const { root, archivePath } = await makeProject(t);
  const zip = await Zip.loadAsync(fs.readFileSync(archivePath));
  const manifest = JSON.parse(await zip.file('manifest.json').async('string'));
  manifest.bundleInfo = { zpm: '3.5.0', timeStamp: 1797542153, csc: '.ip-package' };
  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  zip.file('.ip-package', Buffer.from('intermediate product'));
  const beforeZpks = new Map();
  for (const zpk of manifest.zpks) beforeZpks.set(zpk.name, await zip.file(zpk.name).async('nodebuffer'));
  fs.writeFileSync(archivePath, await zip.generateAsync({ type: 'nodebuffer' }));

  const result = await packageNotices.prepareReleaseArchive(archivePath, root);
  assert.deepEqual(result.removedEntries, ['.ip-package']);
  assert.equal(result.manifestChanged, true);
  const after = await Zip.loadAsync(fs.readFileSync(archivePath), { checkCRC32: true });
  assert.equal(after.file('.ip-package'), null);
  const afterManifest = JSON.parse(await after.file('manifest.json').async('string'));
  assert.equal(Object.prototype.hasOwnProperty.call(afterManifest.bundleInfo, 'csc'), false);
  assert.equal(afterManifest.bundleInfo.zpm, '3.5.0');
  assert.equal(afterManifest.bundleInfo.timeStamp, 1797542153);
  for (const zpk of afterManifest.zpks) {
    const bytes = await after.file(zpk.name).async('nodebuffer');
    assert.deepEqual(bytes, beforeZpks.get(zpk.name));
    assert.equal(distribution.md5(bytes), zpk.md5);
  }
  for (const notice of ['LICENSE', 'THIRD_PARTY_NOTICES.md', 'licenses/LICENSE-NotoSans.txt', 'licenses/LICENSE-Roboto.txt', 'licenses/Apache-2.0.txt', 'licenses/NOTICE-ZML.txt']) {
    assert.ok(after.file(notice), `Missing license notice ${notice}`);
  }
  await ensureSourceAssets(root);
  const verified = await verifyPackage.verifyPackageFile({ root, supplied: archivePath });
  assert.equal(verified.count, 2);
});

test('dangling intermediate manifest references are rejected by verification', async t => {
  const { root, archivePath } = await makeProject(t);
  const zip = await Zip.loadAsync(fs.readFileSync(archivePath));
  const manifest = JSON.parse(await zip.file('manifest.json').async('string'));
  manifest.bundleInfo = { zpm: '3.5.0', csc: '.ip-package' };
  zip.file('manifest.json', JSON.stringify(manifest));
  fs.writeFileSync(archivePath, await zip.generateAsync({ type: 'nodebuffer' }));
  await ensureSourceAssets(root);
  await assert.rejects(() => verifyPackage.verifyPackageFile({ root, supplied: archivePath }), /Manifest references missing intermediate file/);
  await assert.rejects(
    () => distribution.buildDistribution({ ...buildOptions(root, archivePath), qrDocDir: null, updateReadme: false }),
    /Manifest references missing intermediate file/
  );
});

test('distribution input rejects stale release preference and ambiguous dist candidates', async t => {
  const { root, archivePath } = await makeProject(t);
  const releaseDir = path.join(root, 'release');
  fs.mkdirSync(releaseDir, { recursive: true });
  const releaseArchive = path.join(releaseDir, 'Food-Log-1.2.3-round-watches.zab');
  await createArchive(releaseArchive, { bundleA: { settingContent: '// stale release settings\n' } });
  const distDir = path.join(root, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  const distA = path.join(distDir, '20016-Food_Log-1.2.3-20260101000000.zab');
  const distB = path.join(distDir, '20016-Food_Log-1.2.3-20260102000000.zab');
  await createArchive(distA, { bundleA: { settingContent: '// dist A\n' } });
  await createArchive(distB, { bundleA: { settingContent: '// dist B\n' } });
  assert.throws(() => distribution.resolveInputArchive(root, '1.2.3'), /Ambiguous distribution input/);
  fs.rmSync(distB);
  assert.equal(distribution.resolveInputArchive(root, '1.2.3'), path.resolve(distA));
  assert.equal(distribution.resolveInputArchive(root, '1.2.3', 'input.zab'), path.resolve(archivePath));
  assert.equal(distribution.resolveInputArchive(root, '1.2.3', 'release/Food-Log-1.2.3-round-watches.zab'), path.resolve(releaseArchive));

  const explicit = await distribution.buildDistribution({
    root,
    input: 'release/Food-Log-1.2.3-round-watches.zab',
    outDir: path.join(root, 'out-explicit'),
    qrDocDir: null,
    updateReadme: false
  });
  assert.equal(explicit.inputPath, fs.realpathSync.native(releaseArchive));
  assert.equal(explicit.distribution.archive.sha256, distribution.sha256(fs.readFileSync(releaseArchive)));
  const automatic = await distribution.buildDistribution({
    root,
    outDir: path.join(root, 'out-auto'),
    qrDocDir: null,
    updateReadme: false
  });
  assert.equal(automatic.inputPath, fs.realpathSync.native(distA));
  assert.equal(automatic.distribution.archive.sha256, distribution.sha256(fs.readFileSync(distA)));
  assert.notEqual(explicit.distribution.archive.sha256, automatic.distribution.archive.sha256);
});

test('build output selection records the exact new archive and rejects ambiguous builds', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'food-log-build-output-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dist = path.join(root, 'dist');
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, '20016-Food_Log-1.2.3-old.zab'), 'old archive');
  const before = buildOutput.snapshotDistZabs(root);
  const newer = path.join(dist, '20016-Food_Log-1.2.3-new.zab');
  fs.writeFileSync(newer, 'new archive');
  const selected = buildOutput.selectBuiltArchive(root, '1.2.3', before);
  assert.equal(selected, newer);
  assert.throws(() => buildOutput.readBuildRecord(root, '1.2.3'), /No build record/);
  buildOutput.writeBuildRecord(root, {
    schemaVersion: 1,
    version: '1.2.3',
    archive: selected,
    size: fs.statSync(selected).size,
    sha256: distribution.sha256(fs.readFileSync(selected))
  });
  assert.equal(buildOutput.readBuildRecord(root, '1.2.3').archive, selected);
  assert.throws(() => buildOutput.readBuildRecord(root, '9.9.9'), /does not match expected version/);
  const beforeAmbiguous = buildOutput.snapshotDistZabs(root);
  fs.writeFileSync(path.join(dist, '20016-Food_Log-1.2.3-second.zab'), 'second archive');
  fs.writeFileSync(path.join(dist, '20016-Food_Log-1.2.3-third.zab'), 'third archive');
  assert.throws(() => buildOutput.selectBuiltArchive(root, '1.2.3', beforeAmbiguous), /multiple candidate archives/);
});

test('unsafe distribution and QR output directories are rejected without touching sentinel files', async t => {
  const { root, archivePath } = await makeProject(t);
  const sentinel = relative => path.join(root, relative);
  writeFile(root, 'assets/keep.txt', 'keep assets');
  writeFile(root, 'unrelated/keep.txt', 'keep unrelated');
  writeFile(root, 'docs/keep.txt', 'keep docs');
  writeFile(root, 'qr-unrelated/keep.txt', 'keep qr unrelated');

  await assert.rejects(
    () => distribution.buildDistribution({ ...buildOptions(root, archivePath), outDir: path.join(root, 'assets'), qrDocDir: null, updateReadme: false }),
    /overlaps protected source directory: assets/
  );
  assert.equal(fs.readFileSync(sentinel('assets/keep.txt'), 'utf8'), 'keep assets');

  await assert.rejects(
    () => distribution.buildDistribution({ ...buildOptions(root, archivePath), outDir: path.join(root, 'unrelated'), qrDocDir: null, updateReadme: false }),
    /Refusing to replace non-empty directory/
  );
  assert.equal(fs.readFileSync(sentinel('unrelated/keep.txt'), 'utf8'), 'keep unrelated');

  await assert.rejects(
    () => distribution.buildDistribution({ ...buildOptions(root, archivePath), outDir: root, qrDocDir: null, updateReadme: false }),
    /cannot be the repository root/
  );

  const releaseDir = path.join(root, 'release');
  fs.mkdirSync(releaseDir, { recursive: true });
  const releaseArchive = path.join(releaseDir, 'Food-Log-1.2.3-round-watches.zab');
  fs.copyFileSync(archivePath, releaseArchive);
  writeFile(root, 'release/keep.txt', 'keep release');
  await assert.rejects(
    () => distribution.buildDistribution({ ...buildOptions(root, releaseArchive), outDir: releaseDir, qrDocDir: null, updateReadme: false }),
    /would contain or replace the input archive/
  );
  assert.equal(fs.readFileSync(releaseArchive).length, fs.statSync(archivePath).size);
  assert.equal(fs.readFileSync(sentinel('release/keep.txt'), 'utf8'), 'keep release');

  await assert.rejects(
    () => distribution.buildDistribution({ ...buildOptions(root, archivePath), outDir: path.join(root, 'out-safe'), qrDocDir: path.join(root, 'docs'), updateReadme: false }),
    /overlaps protected source directory: docs/
  );
  assert.equal(fs.readFileSync(sentinel('docs/keep.txt'), 'utf8'), 'keep docs');

  await assert.rejects(
    () => distribution.buildDistribution({ ...buildOptions(root, archivePath), outDir: path.join(root, 'out-safe'), qrDocDir: path.join(root, 'qr-unrelated'), updateReadme: false }),
    /Refusing to replace non-empty QR directory/
  );
  assert.equal(fs.readFileSync(sentinel('qr-unrelated/keep.txt'), 'utf8'), 'keep qr unrelated');

  fs.mkdirSync(path.join(root, 'empty-out'));
  const safe = await distribution.buildDistribution({
    ...buildOptions(root, archivePath),
    outDir: path.join(root, 'empty-out'),
    qrDocDir: path.join(root, 'qr-new'),
    updateReadme: false
  });
  assert.ok(fs.existsSync(path.join(safe.outDir, 'distribution.json')));
  assert.ok(fs.existsSync(path.join(root, 'qr-new', distribution.OWNERSHIP_MARKER)));
  assert.equal(fs.readFileSync(sentinel('unrelated/keep.txt'), 'utf8'), 'keep unrelated');
});

test('symlinked or junction output paths are rejected without touching their target', async t => {
  const { root, archivePath } = await makeProject(t);
  const target = path.join(root, 'junction-target');
  fs.mkdirSync(target, { recursive: true });
  fs.writeFileSync(path.join(target, 'keep.txt'), 'junction sentinel');
  const link = path.join(root, 'junction-out');
  let created = false;
  try {
    fs.symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');
    created = true;
  } catch (error) {
    if (!['EPERM', 'EACCES', 'ENOSYS'].includes(error.code)) throw error;
  }
  if (!created) {
    t.diagnostic('Directory link creation is unavailable in this environment');
    return;
  }
  await assert.rejects(
    () => distribution.buildDistribution({ ...buildOptions(root, archivePath), outDir: link, qrDocDir: null, updateReadme: false }),
    /symbolic link or junction/
  );
  assert.equal(fs.readFileSync(path.join(target, 'keep.txt'), 'utf8'), 'junction sentinel');
  assert.equal(fs.readdirSync(target).length, 1);
});

test('failed directory replacement restores previous generated output', async t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'food-log-safe-output-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const target = path.join(base, 'target');
  const target2 = path.join(base, 'target2');
  const staging = path.join(base, 'staging');
  fs.mkdirSync(target);
  fs.mkdirSync(target2);
  fs.mkdirSync(staging);
  fs.writeFileSync(path.join(target, 'old.txt'), 'old output');
  fs.writeFileSync(path.join(target2, 'old2.txt'), 'old qr output');
  fs.writeFileSync(path.join(staging, 'new.txt'), 'new output');
  await assert.rejects(
    () => safeOutput.commitDirectoryReplacements([
      { target, staging },
      { target: target2, staging: path.join(base, 'missing-staging') }
    ]),
    /Staging directory missing/
  );
  assert.equal(fs.readFileSync(path.join(target, 'old.txt'), 'utf8'), 'old output');
  assert.equal(fs.existsSync(path.join(target, 'new.txt')), false);
  assert.equal(fs.readFileSync(path.join(target2, 'old2.txt'), 'utf8'), 'old qr output');
});

test('verified generated distributions and QR inventories can be replaced without ownership markers', async t => {
  const { root, archivePath } = await makeProject(t);
  const outDir = path.join(root, 'release', 'distribution');
  const qrDir = path.join(root, 'docs', 'install-qr');
  const first = await distribution.buildDistribution({ ...buildOptions(root, archivePath), outDir, qrDocDir: qrDir, updateReadme: false, generatedAt: '2026-01-01T00:00:00.000Z' });
  fs.rmSync(path.join(first.outDir, distribution.OWNERSHIP_MARKER));
  fs.rmSync(path.join(qrDir, distribution.OWNERSHIP_MARKER));
  const second = await distribution.buildDistribution({ ...buildOptions(root, archivePath), outDir, qrDocDir: qrDir, updateReadme: false, generatedAt: '2026-01-02T00:00:00.000Z' });
  assert.equal(second.distribution.generatedAt, '2026-01-02T00:00:00.000Z');
  assert.ok(fs.existsSync(path.join(second.outDir, distribution.OWNERSHIP_MARKER)));
  const verified = await distribution.verifyDistribution({ root, dir: second.outDir, skipReadmeCheck: true });
  assert.equal(verified.distribution.generatedAt, '2026-01-02T00:00:00.000Z');
});

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } });
}

function createFakeRemote({ manifest, outDir, draft = false, legacyAssets = [], failFirst = new Map(), inventoryOverride = null }) {
  const files = new Map();
  for (const name of distribution.listDistributionFiles(outDir)) files.set(name, fs.readFileSync(path.join(outDir, name)));
  const legacy = new Map(legacyAssets.map(name => [name, Buffer.from(`legacy ${name}`)]));
  const state = { draft, files, legacy, calls: [], requests: [], failFirst: new Map(failFirst), inventoryOverride };
  const assetList = () => [...files.entries(), ...legacy.entries()].map(([name, buffer]) => ({
    name,
    size: buffer.length,
    digest: `sha256:${distribution.sha256(buffer)}`,
    state: 'uploaded'
  }));
  const fetchImpl = async (url, init = {}) => {
    state.calls.push({ url, headers: init.headers || {} });
    const apiMatch = /^https:\/\/api\.github\.com\/repos\/([^/]+\/[^/]+)\/releases\/tags\/(.+)$/.exec(url);
    if (apiMatch) {
      assert.equal(apiMatch[1], manifest.repository);
      assert.equal(decodeURIComponent(apiMatch[2]), manifest.releaseTag);
      if (state.inventoryOverride) return jsonResponse(state.inventoryOverride);
      return jsonResponse({ tag_name: manifest.releaseTag, draft: state.draft, assets: assetList() });
    }
    const assetPrefix = `https://github.com/${manifest.repository}/releases/download/${manifest.releaseTag}/`;
    if (url.startsWith(assetPrefix)) {
      const name = decodeURIComponent(url.slice(assetPrefix.length));
      state.requests.push(name);
      const remaining = state.failFirst.get(name) || 0;
      if (remaining > 0) {
        state.failFirst.set(name, remaining - 1);
        return new Response('not yet available', { status: 404 });
      }
      if (state.draft) return new Response('draft is private', { status: 404 });
      const buffer = state.files.get(name) || state.legacy.get(name);
      if (!buffer) return new Response('not found', { status: 404 });
      return new Response(buffer, {
        status: 200,
        headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(buffer.length) }
      });
    }
    return new Response('not found', { status: 404 });
  };
  return { state, fetchImpl, assetList };
}

test('remote verification validates every published asset once, decodes QRs and allows documented legacy assets', async t => {
  const { root, archivePath } = await makeProject(t);
  const built = await distribution.buildDistribution(buildOptions(root, archivePath));
  const remote = createFakeRemote({ manifest: built.distribution, outDir: built.outDir, legacyAssets: ['install-qr.png'] });
  const result = await distribution.verifyDistribution({
    root,
    dir: built.outDir,
    remote: true,
    fetchImpl: remote.fetchImpl,
    sleep: async () => {},
    attempts: 2,
    allowedLegacyAssets: ['install-qr.png']
  });
  const expectedCount = distribution.listDistributionFiles(built.outDir).length;
  assert.equal(result.remoteResults.length, expectedCount);
  const assetCalls = remote.state.calls.filter(call => call.url.startsWith('https://github.com/'));
  assert.equal(assetCalls.length, expectedCount);
  for (const call of remote.state.calls) {
    assert.equal(Object.keys(call.headers).some(key => key.toLowerCase() === 'authorization'), false);
  }
  const counts = new Map();
  for (const name of remote.state.requests) counts.set(name, (counts.get(name) || 0) + 1);
  for (const count of counts.values()) assert.equal(count, 1);

  const unexpectedLegacy = createFakeRemote({ manifest: built.distribution, outDir: built.outDir, legacyAssets: ['install-qr.png'] });
  await assert.rejects(
    () => distribution.verifyDistribution({ root, dir: built.outDir, remote: true, fetchImpl: unexpectedLegacy.fetchImpl, sleep: async () => {}, attempts: 1 }),
    /Unexpected remote release asset: install-qr\.png/
  );
});

test('remote verification rejects stale manifests, missing QRs, swapped packages, bad checksums and bad inventory', async t => {
  const { root, archivePath } = await makeProject(t);
  const built = await distribution.buildDistribution(buildOptions(root, archivePath));
  const options = remote => ({
    root,
    dir: built.outDir,
    remote: true,
    fetchImpl: remote.fetchImpl,
    sleep: async () => {},
    attempts: 1
  });
  const makeRemote = () => createFakeRemote({ manifest: built.distribution, outDir: built.outDir });

  {
    const remote = makeRemote();
    const stale = JSON.parse(remote.state.files.get('distribution.json').toString('utf8'));
    stale.generatedAt = '2020-01-01T00:00:00.000Z';
    remote.state.files.set('distribution.json', Buffer.from(JSON.stringify(stale, null, 2) + '\n'));
    await assert.rejects(() => distribution.verifyDistribution(options(remote)), /stale|mismatch/i);
  }
  {
    const remote = makeRemote();
    const qrName = built.distribution.packages[0].qrFilename;
    remote.state.files.delete(qrName);
    await assert.rejects(() => distribution.verifyDistribution(options(remote)), /Missing remote release asset: .*qr\.png/i);
  }
  {
    const remote = makeRemote();
    const [first, second] = built.distribution.packages;
    const firstBytes = remote.state.files.get(first.filename);
    const secondBytes = remote.state.files.get(second.filename);
    remote.state.files.set(first.filename, secondBytes);
    remote.state.files.set(second.filename, firstBytes);
    await assert.rejects(() => distribution.verifyDistribution(options(remote)), /digest mismatch|SHA-256 mismatch|size mismatch/i);
  }
  {
    const remote = makeRemote();
    const checksums = remote.state.files.get('SHA256SUMS.txt').toString('utf8');
    remote.state.files.set('SHA256SUMS.txt', Buffer.from(checksums.replace(/^[0-9a-f]{64}/m, '0'.repeat(64))));
    await assert.rejects(() => distribution.verifyDistribution(options(remote)), /digest mismatch|SHA-256 mismatch|checksum/i);
  }
  {
    const remote = makeRemote();
    const pkg = built.distribution.packages[0];
    const wrongQr = await renderQrPng(`zpkd1://github.com/other/repo/releases/download/v1.2.3/${pkg.filename}`);
    remote.state.files.set(pkg.qrFilename, wrongQr);
    await assert.rejects(() => distribution.verifyDistribution(options(remote)), /size mismatch|digest mismatch|SHA-256 mismatch|Remote QR payload mismatch/i);
  }
  {
    const remote = makeRemote();
    const [pkg] = built.distribution.packages;
    const fullBody = remote.state.files.get(pkg.filename);
    remote.state.files.set(pkg.filename, Buffer.concat([fullBody, Buffer.from([0])]));
    await assert.rejects(() => distribution.verifyDistribution(options(remote)), /size mismatch|digest mismatch/i);
  }
  {
    const remote = makeRemote();
    const assets = remote.assetList();
    assets.push({ ...assets[0] });
    remote.state.inventoryOverride = { tag_name: built.distribution.releaseTag, draft: false, assets };
    await assert.rejects(() => distribution.verifyDistribution(options(remote)), /Duplicate remote release asset/);
  }
  {
    const remote = makeRemote();
    remote.state.inventoryOverride = { tag_name: built.distribution.releaseTag, draft: true, assets: remote.assetList() };
    await assert.rejects(() => distribution.verifyDistribution(options(remote)), /still a draft/);
  }
  {
    const remote = makeRemote();
    const assets = remote.assetList();
    const unexpected = { name: 'unexpected-stale.bin', size: 1, digest: `sha256:${'0'.repeat(64)}`, state: 'uploaded' };
    remote.state.inventoryOverride = { tag_name: built.distribution.releaseTag, draft: false, assets: [...assets, unexpected] };
    await assert.rejects(() => distribution.verifyDistribution(options(remote)), /Unexpected remote release asset: unexpected-stale\.bin/);
  }
  {
    const remote = makeRemote();
    const qrName = built.distribution.packages[0].qrFilename;
    const assets = remote.assetList().filter(asset => asset.name !== qrName);
    remote.state.inventoryOverride = { tag_name: built.distribution.releaseTag, draft: false, assets };
    await assert.rejects(() => distribution.verifyDistribution(options(remote)), /Missing remote release asset: .*qr\.png/);
  }
});

test('remote verification retries temporary propagation failures with bounded attempts and enforces limits', async t => {
  const { root, archivePath } = await makeProject(t);
  const built = await distribution.buildDistribution(buildOptions(root, archivePath));
  {
    const remote = createFakeRemote({ manifest: built.distribution, outDir: built.outDir, failFirst: new Map([['distribution.json', 1]]) });
    const result = await distribution.verifyDistribution({
      root,
      dir: built.outDir,
      remote: true,
      fetchImpl: remote.fetchImpl,
      sleep: async () => {},
      attempts: 3
    });
    assert.equal(result.remoteResults.length, distribution.listDistributionFiles(built.outDir).length);
    assert.equal(remote.state.requests.filter(name => name === 'distribution.json').length, 2);
  }
  {
    const remote = createFakeRemote({ manifest: built.distribution, outDir: built.outDir, failFirst: new Map([['distribution.json', 99]]) });
    await assert.rejects(
      () => distribution.verifyDistribution({ root, dir: built.outDir, remote: true, fetchImpl: remote.fetchImpl, sleep: async () => {}, attempts: 2 }),
      /HTTP 404/
    );
    assert.equal(remote.state.requests.filter(name => name === 'distribution.json').length, 2);
  }
  await assert.rejects(
    () => remoteVerification.fetchWithRedirects('https://example.invalid/huge', {
      fetchImpl: async () => new Response(Buffer.alloc(100), { status: 200, headers: { 'content-length': '100' } }),
      maxBytes: 10
    }),
    /size limit/
  );
  await assert.rejects(
    () => remoteVerification.fetchWithRetries('https://example.invalid/slow', {
      fetchImpl: (url, init) => new Promise((resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new Error('aborted')));
      }),
      timeoutMs: 10,
      attempts: 1
    }),
    /timed out/
  );
});

function localAssetEntries(outDir) {
  return distribution.listDistributionFiles(outDir).map(name => {
    const buffer = fs.readFileSync(path.join(outDir, name));
    return { name, size: buffer.length, digest: `sha256:${distribution.sha256(buffer)}`, state: 'uploaded' };
  });
}

function createMockGitHub(options = {}) {
  const appConfig = options.appConfig || baseProjectConfig().appConfig;
  const state = {
    release: options.release
      ? {
        tagName: options.release.tagName,
        url: options.release.url || `https://github.com/${options.release.repo || 'Farmfield/food-log-public'}/releases/tag/${options.release.tagName}`,
        isDraft: Boolean(options.release.isDraft),
        isPrerelease: Boolean(options.release.isPrerelease),
        assets: (options.release.assets || []).map(asset => ({ ...asset }))
      }
      : null,
    buffers: new Map(options.buffers || []),
    taggedConfig: options.taggedConfig || appConfig,
    calls: [],
    events: [],
    uploadAttempts: 0,
    uploadCounter: 0,
    failUploadAt: options.failUploadAt || null,
    inventoryMutator: options.inventoryMutator || null,
    inventoryApplied: false,
    draftDuringUploads: [],
    keepDraftOnSetFalse: Boolean(options.keepDraftOnSetFalse),
    notesFile: null
  };
  function snapshotRelease() {
    if (!state.release) return null;
    let snapshot = { ...state.release, assets: state.release.assets.map(asset => ({ ...asset })) };
    if (state.inventoryMutator && state.uploadAttempts > 0 && !state.inventoryApplied) {
      state.inventoryApplied = true;
      snapshot = state.inventoryMutator(snapshot) || snapshot;
    }
    return snapshot;
  }
  const adapter = {
    async getRelease() {
      state.events.push('getRelease');
      state.calls.push(['getRelease']);
      return snapshotRelease();
    },
    async getTaggedAppConfig() {
      state.events.push('getTaggedAppConfig');
      state.calls.push(['getTaggedAppConfig']);
      return state.taggedConfig;
    },
    async createDraftRelease({ tag, repo, title, notes, notesFile, target }) {
      state.events.push('createDraftRelease');
      state.calls.push(['createDraftRelease', tag, repo, title, notesFile || notes, target]);
      if (state.release) throw new Error('Release already exists');
      state.release = {
        tagName: tag,
        url: `https://github.com/${repo}/releases/tag/${tag}`,
        isDraft: true,
        isPrerelease: false,
        assets: []
      };
    },
    async uploadAsset({ tag, filePath, clobber }) {
      const name = path.basename(filePath);
      state.events.push(`upload:${name}${clobber ? ':clobber' : ''}`);
      state.calls.push(['uploadAsset', name, Boolean(clobber)]);
      state.uploadAttempts++;
      if (!state.release || state.release.tagName !== tag) throw new Error('Missing release for upload');
      state.draftDuringUploads.push(state.release.isDraft);
      state.uploadCounter++;
      if (state.failUploadAt && state.uploadCounter === state.failUploadAt) {
        state.failUploadAt = null;
        throw new Error('simulated network interruption');
      }
      const buffer = fs.readFileSync(filePath);
      const asset = { name, size: buffer.length, digest: `sha256:${distribution.sha256(buffer)}`, state: 'uploaded' };
      const index = state.release.assets.findIndex(item => item.name === name);
      if (index >= 0) state.release.assets[index] = asset;
      else state.release.assets.push(asset);
      state.buffers.set(name, buffer);
    },
    async updateNotes({ notesFile }) {
      state.events.push('updateNotes');
      state.calls.push(['updateNotes', notesFile]);
      state.notesFile = notesFile;
    },
    async setDraft({ draft }) {
      state.events.push(`setDraft:${draft}`);
      state.calls.push(['setDraft', draft]);
      if (!state.release) throw new Error('Missing release for draft update');
      if (draft === false && state.keepDraftOnSetFalse) return;
      state.release.isDraft = draft;
    }
  };
  return { adapter, state };
}

function preloadReleaseAsset(state, name, buffer) {
  state.release.assets.push({
    name,
    size: buffer.length,
    digest: `sha256:${distribution.sha256(buffer)}`,
    state: 'uploaded'
  });
  state.buffers.set(name, buffer);
}

function createMockPublicFetch(state, manifest, events = state.events) {
  const requests = [];
  const fetchImpl = async (url, init = {}) => {
    requests.push({ url, headers: init.headers || {} });
    const apiMatch = /^https:\/\/api\.github\.com\/repos\/([^/]+\/[^/]+)\/releases\/tags\/(.+)$/.exec(url);
    if (apiMatch) {
      events.push('public-api');
      if (apiMatch[1] !== manifest.repository || decodeURIComponent(apiMatch[2]) !== manifest.releaseTag) {
        return jsonResponse({ message: 'not found' }, 404);
      }
      return jsonResponse({
        tag_name: manifest.releaseTag,
        draft: state.release ? state.release.isDraft : true,
        assets: state.release ? state.release.assets.map(asset => ({ ...asset })) : []
      });
    }
    const prefix = `https://github.com/${manifest.repository}/releases/download/${manifest.releaseTag}/`;
    if (url.startsWith(prefix)) {
      const name = decodeURIComponent(url.slice(prefix.length));
      events.push(`public:${name}`);
      if (!state.release || state.release.isDraft) return new Response('draft is not public', { status: 404 });
      const asset = state.release.assets.find(item => item.name === name);
      const buffer = state.buffers.get(name);
      if (!asset || !buffer) return new Response('not found', { status: 404 });
      return new Response(buffer, {
        status: 200,
        headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(buffer.length) }
      });
    }
    events.push('public-missing');
    return new Response('not found', { status: 404 });
  };
  return { fetchImpl, requests };
}

test('publishRelease validates repository, tag and tagged source revision before changing a release', async t => {
  const { root, archivePath } = await makeProject(t);
  const built = await distribution.buildDistribution(buildOptions(root, archivePath));
  {
    const { adapter, state } = createMockGitHub({ release: { tagName: 'v1.2.3', isDraft: true, assets: [] } });
    await assert.rejects(
      () => releasePublishing.publishRelease({ root, dir: built.outDir, tag: 'v1.2.3', repository: 'Other/repo', adapter, verifyRemote: async () => ({ remoteResults: [] }) }),
      /does not match distribution\.repository/
    );
    assert.equal(state.events.length, 0);
  }
  {
    const { adapter, state } = createMockGitHub({ release: { tagName: 'v1.2.3', isDraft: true, assets: [] } });
    await assert.rejects(
      () => releasePublishing.publishRelease({ root, dir: built.outDir, tag: 'v9.9.9', adapter, verifyRemote: async () => ({ remoteResults: [] }) }),
      /does not match app\.json version/
    );
    assert.equal(state.events.length, 0);
  }
  {
    const badConfig = JSON.parse(JSON.stringify(baseProjectConfig().appConfig));
    badConfig.app.version.code = 99;
    const { adapter, state } = createMockGitHub({
      release: { tagName: 'v1.2.3', isDraft: true, assets: [] },
      taggedConfig: badConfig
    });
    await assert.rejects(
      () => releasePublishing.publishRelease({ root, dir: built.outDir, tag: 'v1.2.3', repository: 'Farmfield/food-log-public', adapter, verifyRemote: async () => ({ remoteResults: [] }) }),
      /does not match app\.json/
    );
    assert.equal(state.events.some(event => event.startsWith('upload:')), false);
    assert.equal(state.events.includes('setDraft:false'), false);
    assert.equal(state.release.isDraft, true);
  }
});

test('publishRelease creates new releases as drafts, validates inventory and publishes afterwards', async t => {
  const { root, archivePath } = await makeProject(t);
  const built = await distribution.buildDistribution(buildOptions(root, archivePath));
  const expectedCount = distribution.listDistributionFiles(built.outDir).length;
  const mock = createMockGitHub({ release: null });
  let verifyCalled = false;
  const result = await releasePublishing.publishRelease({
    root,
    dir: built.outDir,
    tag: 'v1.2.3',
    repository: 'Farmfield/food-log-public',
    create: true,
    adapter: mock.adapter,
    verifyRemote: async context => {
      verifyCalled = true;
      assert.equal(mock.state.release.isDraft, false);
      assert.equal(mock.state.release.assets.length, expectedCount);
      assert.equal(context.publishedNow, true);
      return { remoteResults: [] };
    }
  });
  assert.equal(result.createdDraft, true);
  assert.equal(result.publishedNow, true);
  assert.equal(result.uploaded.length, expectedCount);
  assert.equal(mock.state.release.isDraft, false);
  assert.equal(verifyCalled, true);
  assert.ok(mock.state.draftDuringUploads.every(Boolean));
  const createIndex = mock.state.events.indexOf('createDraftRelease');
  const firstUploadIndex = mock.state.events.findIndex(event => event.startsWith('upload:'));
  const lastUploadIndex = mock.state.events.reduce((last, event, index) => event.startsWith('upload:') ? index : last, -1);
  const inventoryIndex = mock.state.events.findIndex((event, index) => index > lastUploadIndex && event === 'getRelease');
  const publishIndex = mock.state.events.indexOf('setDraft:false');
  assert.ok(createIndex >= 0 && createIndex < firstUploadIndex);
  assert.ok(lastUploadIndex < inventoryIndex && inventoryIndex < publishIndex);
  assert.equal(mock.state.events.filter(event => event.startsWith('setDraft:')).length, 1);
});

test('publishRelease completes an existing draft and supports safe retry after an interrupted upload', async t => {
  const { root, archivePath } = await makeProject(t);
  const built = await distribution.buildDistribution(buildOptions(root, archivePath));
  const expectedCount = distribution.listDistributionFiles(built.outDir).length;
  {
    const archiveName = built.distribution.archive.filename;
    const archiveBytes = fs.readFileSync(path.join(built.outDir, archiveName));
    const mock = createMockGitHub({ release: { tagName: 'v1.2.3', isDraft: true, assets: [] } });
    preloadReleaseAsset(mock.state, archiveName, archiveBytes);
    const result = await releasePublishing.publishRelease({
      root,
      dir: built.outDir,
      tag: 'v1.2.3',
      repository: 'Farmfield/food-log-public',
      adapter: mock.adapter,
      verifyRemote: async () => ({ remoteResults: [] })
    });
    assert.equal(result.createdDraft, false);
    assert.equal(result.publishedNow, true);
    assert.equal(result.uploaded.length, expectedCount - 1);
    assert.ok(result.unchanged.includes(archiveName));
    assert.equal(mock.state.release.isDraft, false);
    const lastUpload = mock.state.events.reduce((last, event, i) => event.startsWith('upload:') ? i : last, -1);
    assert.ok(mock.state.events.indexOf('setDraft:false') > lastUpload);
  }
  {
    const mock = createMockGitHub({ release: null, failUploadAt: 2 });
    await assert.rejects(
      () => releasePublishing.publishRelease({
        root,
        dir: built.outDir,
        tag: 'v1.2.3',
        repository: 'Farmfield/food-log-public',
        create: true,
        adapter: mock.adapter,
        verifyRemote: async () => ({ remoteResults: [] })
      }),
      /Upload interrupted/
    );
    assert.equal(mock.state.release.isDraft, true);
    assert.equal(mock.state.events.includes('setDraft:false'), false);
    assert.equal(mock.state.release.assets.length, 1);
    const retry = await releasePublishing.publishRelease({
      root,
      dir: built.outDir,
      tag: 'v1.2.3',
      repository: 'Farmfield/food-log-public',
      adapter: mock.adapter,
      verifyRemote: async () => ({ remoteResults: [] })
    });
    assert.equal(retry.publishedNow, true);
    assert.equal(retry.uploaded.length, expectedCount - 1);
    assert.equal(mock.state.release.isDraft, false);
    assert.equal(mock.state.release.assets.length, expectedCount);
  }
});

test('publishRelease keeps incomplete or failed releases as drafts and rolls back failed public verification', async t => {
  const { root, archivePath } = await makeProject(t);
  const built = await distribution.buildDistribution(buildOptions(root, archivePath));
  {
    const mock = createMockGitHub({
      release: null,
      inventoryMutator: snapshot => ({
        ...snapshot,
        assets: snapshot.assets.filter(asset => asset.name !== 'distribution.json')
      })
    });
    await assert.rejects(
      () => releasePublishing.publishRelease({
        root,
        dir: built.outDir,
        tag: 'v1.2.3',
        repository: 'Farmfield/food-log-public',
        create: true,
        adapter: mock.adapter,
        verifyRemote: async () => ({ remoteResults: [] })
      }),
      /Missing required asset after upload: distribution\.json/
    );
    assert.equal(mock.state.release.isDraft, true);
    assert.equal(mock.state.events.includes('setDraft:false'), false);
  }
  {
    const mock = createMockGitHub({ release: null });
    await assert.rejects(
      () => releasePublishing.publishRelease({
        root,
        dir: built.outDir,
        tag: 'v1.2.3',
        repository: 'Farmfield/food-log-public',
        create: true,
        adapter: mock.adapter,
        verifyRemote: async () => { throw new Error('simulated public verification failure'); }
      }),
      /returned to draft/
    );
    assert.equal(mock.state.release.isDraft, true);
    assert.deepEqual(mock.state.events.filter(event => event.startsWith('setDraft:')), ['setDraft:false', 'setDraft:true']);
  }
  {
    const mock = createMockGitHub({ release: null, keepDraftOnSetFalse: true });
    await assert.rejects(
      () => releasePublishing.publishRelease({
        root,
        dir: built.outDir,
        tag: 'v1.2.3',
        repository: 'Farmfield/food-log-public',
        create: true,
        adapter: mock.adapter,
        verifyRemote: async () => ({ remoteResults: [] })
      }),
      /did not transition from draft to published/
    );
    assert.equal(mock.state.release.isDraft, true);
  }
});

test('publishRelease re-runs a completed release without mutation and refuses immutable package replacement', async t => {
  const { root, archivePath } = await makeProject(t);
  const built = await distribution.buildDistribution(buildOptions(root, archivePath));
  const expectedCount = distribution.listDistributionFiles(built.outDir).length;
  {
    const mock = createMockGitHub({
      release: { tagName: 'v1.2.3', isDraft: false, assets: localAssetEntries(built.outDir) }
    });
    const result = await releasePublishing.publishRelease({
      root,
      dir: built.outDir,
      tag: 'v1.2.3',
      repository: 'Farmfield/food-log-public',
      adapter: mock.adapter,
      verifyRemote: async context => {
        assert.equal(context.publishedNow, false);
        assert.equal(mock.state.release.isDraft, false);
        return { remoteResults: [] };
      }
    });
    assert.equal(result.unchanged.length, expectedCount);
    assert.equal(result.uploaded.length, 0);
    assert.equal(result.replaced.length, 0);
    assert.equal(result.publishedNow, false);
    assert.equal(mock.state.release.isDraft, false);
    assert.equal(mock.state.events.some(event => event.startsWith('upload:') || event.startsWith('setDraft:') || event === 'updateNotes' || event === 'createDraftRelease'), false);
  }
  for (const immutableName of [built.distribution.archive.filename, built.distribution.packages[0].filename]) {
    const assets = localAssetEntries(built.outDir).map(asset => asset.name === immutableName
      ? { ...asset, digest: `sha256:${'0'.repeat(64)}`, size: asset.size + 1 }
      : asset);
    const mock = createMockGitHub({ release: { tagName: 'v1.2.3', isDraft: true, assets } });
    await assert.rejects(
      () => releasePublishing.publishRelease({
        root,
        dir: built.outDir,
        tag: 'v1.2.3',
        repository: 'Farmfield/food-log-public',
        adapter: mock.adapter,
        verifyRemote: async () => ({ remoteResults: [] })
      }),
      /Refusing to replace already published package asset/
    );
    assert.equal(mock.state.events.some(event => event.startsWith('upload:') || event.startsWith('setDraft:')), false);
    assert.equal(mock.state.release.isDraft, true);
    assert.equal(mock.state.release.assets.find(asset => asset.name === immutableName).digest, `sha256:${'0'.repeat(64)}`);
  }
});

test('GitHub CLI adapter uses draft creation, authenticated API inventory and draft=false publishing commands', async () => {
  const commands = [];
  const appConfig = baseProjectConfig().appConfig;
  const fakeExec = args => {
    commands.push(args);
    if (args[0] === 'api' && args[1].includes('/releases/tags/')) {
      return JSON.stringify({ tag_name: 'v1.2.3', draft: true, html_url: 'https://github.com/Farmfield/food-log-public/releases/tag/v1.2.3', assets: [] });
    }
    if (args[0] === 'api' && args[1].includes('/contents/app.json')) {
      return JSON.stringify({ content: Buffer.from(JSON.stringify(appConfig)).toString('base64') });
    }
    return '';
  };
  const adapter = releasePublishing.createGhAdapter({ exec: fakeExec });
  const release = await adapter.getRelease('v1.2.3', 'Farmfield/food-log-public');
  assert.equal(release.isDraft, true);
  assert.equal(commands[0][0], 'api');
  assert.match(commands[0][1], /repos\/Farmfield\/food-log-public\/releases\/tags\/v1\.2\.3$/);
  await adapter.createDraftRelease({ tag: 'v1.2.3', repo: 'Farmfield/food-log-public', title: 'Food Log', notes: 'notes' });
  assert.ok(commands.at(-1).includes('--draft'));
  assert.ok(commands.at(-1).includes('--verify-tag'));
  await adapter.uploadAsset({ tag: 'v1.2.3', repo: 'Farmfield/food-log-public', filePath: 'package.zip', clobber: true });
  assert.ok(commands.at(-1).includes('--clobber'));
  await adapter.setDraft({ tag: 'v1.2.3', repo: 'Farmfield/food-log-public', draft: false });
  assert.ok(commands.at(-1).includes('--draft=false'));
  await adapter.setDraft({ tag: 'v1.2.3', repo: 'Farmfield/food-log-public', draft: true });
  assert.ok(commands.at(-1).includes('--draft=true'));
  const tagged = await adapter.getTaggedAppConfig('Farmfield/food-log-public', 'v1.2.3');
  assert.equal(tagged.app.appId, APP_ID);
});

test('end-to-end release pipeline verifies archive, builds, uploads, validates inventory, publishes draft and verifies public downloads', async t => {
  const { root, archivePath } = await makeProject(t);
  await ensureSourceAssets(root);
  const releaseInputDir = path.join(root, 'release-input');
  fs.mkdirSync(releaseInputDir, { recursive: true });
  const actionsArchive = path.join(releaseInputDir, 'Food-Log-1.2.3-round-watches.zab');
  fs.copyFileSync(archivePath, actionsArchive);

  const verifiedArchive = await verifyPackage.verifyPackageFile({ root, supplied: actionsArchive });
  assert.equal(verifiedArchive.count, 2);

  const built = await distribution.buildDistribution({
    root,
    input: actionsArchive,
    outDir: path.join(root, 'release', 'distribution'),
    qrDocDir: path.join(root, 'docs', 'install-qr'),
    generatedAt: '2026-12-17T00:00:00.000Z'
  });
  const local = await distribution.verifyDistribution({ root, dir: built.outDir });
  assert.equal(local.distribution.version, VERSION.name);
  for (const pkg of built.distribution.packages) {
    const decoded = await decodeQrPng(fs.readFileSync(path.join(built.outDir, pkg.qrFilename)));
    assert.equal(decoded.data, pkg.installUrl);
  }

  const expectedCount = distribution.listDistributionFiles(built.outDir).length;
  const archiveName = built.distribution.archive.filename;
  const archiveBytes = fs.readFileSync(path.join(built.outDir, archiveName));
  const mock = createMockGitHub({ release: { tagName: 'v1.2.3', isDraft: true, assets: [] } });
  preloadReleaseAsset(mock.state, archiveName, archiveBytes);
  const publicTransport = createMockPublicFetch(mock.state, built.distribution, mock.state.events);
  const result = await releasePublishing.publishRelease({
    root,
    dir: built.outDir,
    tag: 'v1.2.3',
    repository: 'Farmfield/food-log-public',
    adapter: mock.adapter,
    verifyRemote: async context => {
      const remote = await distribution.verifyDistribution({
        root: context.root,
        dir: context.dir,
        remote: true,
        fetchImpl: publicTransport.fetchImpl,
        sleep: async () => {},
        attempts: 1
      });
      mock.state.events.push('verifyRemoteComplete');
      return remote;
    }
  });

  assert.equal(result.publishedNow, true);
  assert.equal(mock.state.release.isDraft, false);
  assert.equal(result.uploaded.length, expectedCount - 1);
  assert.ok(result.unchanged.includes(archiveName));
  assert.equal(mock.state.release.assets.length, expectedCount);
  for (const name of distribution.listDistributionFiles(built.outDir)) {
    assert.ok(mock.state.release.assets.some(asset => asset.name === name), `Missing release asset ${name}`);
  }
  const events = mock.state.events;
  const lastUploadIndex = events.reduce((last, event, index) => event.startsWith('upload:') ? index : last, -1);
  const inventoryIndex = events.findIndex((event, index) => index > lastUploadIndex && event === 'getRelease');
  const publishIndex = events.indexOf('setDraft:false');
  const firstPublicIndex = events.findIndex(event => event.startsWith('public'));
  const verifyIndex = events.indexOf('verifyRemoteComplete');
  assert.ok(lastUploadIndex >= 0 && lastUploadIndex < inventoryIndex && inventoryIndex < publishIndex && publishIndex < firstPublicIndex && firstPublicIndex < verifyIndex);
  assert.equal(events.filter(event => event === 'setDraft:true').length, 0);
  assert.equal(result.remoteResults.length, expectedCount);
  assert.equal(publicTransport.requests.length, expectedCount + 1);
  for (const request of publicTransport.requests) {
    assert.equal(Object.keys(request.headers).some(key => key.toLowerCase() === 'authorization'), false);
  }
  const counts = new Map();
  for (const event of events.filter(event => event.startsWith('public:'))) counts.set(event, (counts.get(event) || 0) + 1);
  for (const count of counts.values()) assert.equal(count, 1);
});

test('end-to-end release pipeline fails and keeps the draft when an asset is missing or public verification fails', async t => {
  const { root, archivePath } = await makeProject(t);
  await ensureSourceAssets(root);
  const releaseInputDir = path.join(root, 'release-input');
  fs.mkdirSync(releaseInputDir, { recursive: true });
  const actionsArchive = path.join(releaseInputDir, 'Food-Log-1.2.3-round-watches.zab');
  fs.copyFileSync(archivePath, actionsArchive);
  const built = await distribution.buildDistribution({
    root,
    input: actionsArchive,
    outDir: path.join(root, 'release', 'distribution'),
    qrDocDir: path.join(root, 'docs', 'install-qr'),
    generatedAt: '2026-12-17T00:00:00.000Z'
  });
  const archiveName = built.distribution.archive.filename;
  const archiveBytes = fs.readFileSync(path.join(built.outDir, archiveName));
  {
    const mock = createMockGitHub({
      release: { tagName: 'v1.2.3', isDraft: true, assets: [] },
      inventoryMutator: snapshot => ({ ...snapshot, assets: snapshot.assets.filter(asset => asset.name !== built.distribution.packages[0].qrFilename) })
    });
    preloadReleaseAsset(mock.state, archiveName, archiveBytes);
    const publicTransport = createMockPublicFetch(mock.state, built.distribution);
    await assert.rejects(
      () => releasePublishing.publishRelease({
        root,
        dir: built.outDir,
        tag: 'v1.2.3',
        repository: 'Farmfield/food-log-public',
        adapter: mock.adapter,
        verifyRemote: async () => {
          await distribution.verifyDistribution({ root, dir: built.outDir, remote: true, fetchImpl: publicTransport.fetchImpl, sleep: async () => {}, attempts: 1 });
          return { remoteResults: [] };
        }
      }),
      /Missing required asset after upload/
    );
    assert.equal(mock.state.release.isDraft, true);
    assert.equal(mock.state.events.some(event => event.startsWith('public')), false);
  }
  {
    const mock = createMockGitHub({ release: { tagName: 'v1.2.3', isDraft: true, assets: [] } });
    preloadReleaseAsset(mock.state, archiveName, archiveBytes);
    const qrName = built.distribution.packages[0].qrFilename;
    const publicTransport = createMockPublicFetch(mock.state, built.distribution);
    await assert.rejects(
      () => releasePublishing.publishRelease({
        root,
        dir: built.outDir,
        tag: 'v1.2.3',
        repository: 'Farmfield/food-log-public',
        adapter: mock.adapter,
        verifyRemote: async () => {
          mock.state.buffers.delete(qrName);
          await distribution.verifyDistribution({ root, dir: built.outDir, remote: true, fetchImpl: publicTransport.fetchImpl, sleep: async () => {}, attempts: 1 });
          return { remoteResults: [] };
        }
      }),
      /returned to draft/
    );
    assert.equal(mock.state.release.isDraft, true);
    assert.equal(mock.state.events.includes('setDraft:true'), true);
    assert.equal(publicTransport.requests.some(request => request.url.endsWith(qrName)), true);
  }
});

test('release tag validation uses app.json before workflow outputs are created', async t => {
  const { root } = await makeProject(t);
  const appConfig = baseProjectConfig().appConfig;
  assert.equal(releaseTag.validateReleaseTag(appConfig, ''), 'v1.2.3');
  assert.equal(releaseTag.validateReleaseTag(appConfig, 'v1.2.3'), 'v1.2.3');
  assert.throws(() => releaseTag.validateReleaseTag(appConfig, 'v9.9.9'), /does not match app\.json version/);
  assert.throws(() => releaseTag.validateReleaseTag(appConfig, 'v1.2.3;echo nope'), /Invalid release tag/);
  const outputFile = path.join(root, 'github-output.txt');
  const ok = spawnSync(process.execPath, [
    path.join(repositoryRoot, 'scripts', 'resolve-release-tag.cjs'),
    '--root', root,
    '--tag', 'v1.2.3',
    '--github-output', outputFile
  ], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  const output = fs.readFileSync(outputFile, 'utf8');
  assert.match(output, /tag=v1\.2\.3/);
  assert.match(output, /version=1\.2\.3/);
  assert.match(output, /version_code=42/);
  const bad = spawnSync(process.execPath, [
    path.join(repositoryRoot, 'scripts', 'resolve-release-tag.cjs'),
    '--root', root,
    '--tag', 'v9.9.9'
  ], { encoding: 'utf8' });
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /does not match app\.json version/);
});
test('authenticated draft lookup survives a by-tag 404 and paginates', async () => {
  const adapter = releasePublishing.createGhAdapter({ exec: ([cmd, route]) => {
    assert.equal(cmd, 'api');
    if (route.includes('/releases/tags/')) throw new Error('HTTP 404');
    if (route.endsWith('&page=1')) return JSON.stringify(Array(100).fill({ draft: false }));
    assert.ok(route.endsWith('&page=2'));
    return JSON.stringify([{ draft: true, tag_name: 'v1.2.3', assets: [{name:'watch.zab'}] }]);
  }});
  const result = await adapter.getRelease('v1.2.3', 'Farmfield/food-log-public');
  assert.equal(result.isDraft, true);
  assert.equal(result.assets[0].name, 'watch.zab');
  assert.equal(await adapter.getRelease('v1.2.4', 'Farmfield/food-log-public'), null);
});

test('generated markers do not authorize deleting unrelated files added later', async t => {
  const { root, archivePath } = await makeProject(t);
  const qrDocDir = path.join(root, 'docs', 'install-qr');
  const opts = { ...buildOptions(root, archivePath), qrDocDir, updateReadme: false };
  const {outDir} = await distribution.buildDistribution(opts);
  for (const dir of [outDir, qrDocDir]) {
    const file = path.join(dir, 'keep.txt');
    fs.writeFileSync(file, 'user data');
    await assert.rejects(() => distribution.buildDistribution(opts), /unrelated entry/);
    assert.equal(fs.readFileSync(file, 'utf8'), 'user data');
    fs.unlinkSync(file);
  }
  await distribution.buildDistribution(opts);
});

test('publisher honors dry runs passed through npm configuration or argv', () => {
  const { parseArgs } = require('../scripts/publish-release.cjs');
  assert.equal(parseArgs(['--create'], {npm_config_dry_run:'true'}).dryRun, true);
  assert.equal(parseArgs(['--dry-run'], {}).dryRun, true);
  assert.equal(parseArgs([], {}).dryRun, false);
});
