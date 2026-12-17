// Distribution pipeline for Zepp OS watch applications.
// Builds device-specific installation ZIPs, release manifest and QR codes from
// an already completed multi-device .zab build. No Zeus upload is required.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const Zip = require('jszip');
const { renderQrPng, decodeQrPng } = require('./qr.cjs');
const { resolveDistributionInput } = require('./archive-input.cjs');
const { validateManifestReferences } = require('./manifest-validation.cjs');
const {
  OWNERSHIP_MARKER,
  inspectOutputDirectory,
  writeOwnershipMarker,
  validateOwnershipMarker,
  commitDirectoryReplacements,
  lstatSafe
} = require('./safe-output.cjs');
const {
  verifyRemoteRelease,
  verifyRemotePackage,
  fetchWithRedirects,
  fetchWithRetries
} = require('./remote-verification.cjs');

const SCHEMA_VERSION = 1;
const DEFAULT_REPOSITORY = 'Farmfield/food-log-public';
const DEFAULT_OUT_DIR = path.join('release', 'distribution');
const DEFAULT_QR_DOC_DIR = path.join('docs', 'install-qr');
const INSTALL_SCHEME = 'zpkd1://';
const README_BEGIN = '<!-- BEGIN GENERATED INSTALLATION QR -->';
const README_END = '<!-- END GENERATED INSTALLATION QR -->';

const ARCHIVE_LICENSE_FILES = [
  'LICENSE',
  'THIRD_PARTY_NOTICES.md',
  'licenses/LICENSE-NotoSans.txt',
  'licenses/LICENSE-Roboto.txt',
  'licenses/Apache-2.0.txt',
  'licenses/NOTICE-ZML.txt'
];

const DISTRIBUTION_DOC_FILES = [
  ['LICENSE', 'LICENSE'],
  ['THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_NOTICES.md'],
  ['LICENSE-NotoSans.txt', 'LICENSE-NotoSans.txt'],
  ['assets/balance-2/fonts/LICENSE-Roboto.txt', 'LICENSE-Roboto.txt'],
  ['licenses/Apache-2.0.txt', 'Apache-2.0.txt'],
  ['licenses/NOTICE-ZML.txt', 'NOTICE-ZML.txt'],
  ['COMPATIBILITY.md', 'COMPATIBILITY.md']
];

const REQUIRED_DEVICE_FILES = [
  'page/index.js',
  'page/food.js',
  'app-widget/index.js',
  'assets/back-arrow.png',
  'assets/fonts/NotoSans-Regular.ttf',
  'assets/fonts/card-bold.ttf',
  'assets/home-food.png',
  'assets/home-flame.png',
  'assets/home-exercise.png'
];

const REQUIRED_APP_SIDE_FILES = ['app.json', 'app-side.js', 'setting.js'];

const FORBIDDEN_PATH = /(^|\/)(helper-config\.js|\.env(?:\.[^/]*)?|id_rsa|id_ed25519|credentials?\.json|secrets?\.json|[^/]*\.pem|[^/]*\.key|[^/]*\.log|node_modules|\.git|\.zeus)(\/|$)/i;

const CREDENTIAL_PATTERNS = [
  ['private key', /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,})\b/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['bearer token', /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}/],
  ['embedded pairing token', /\b(?:bridgeToken|pairingToken|HELPER_TOKEN|authToken|accessToken|apiKey)\b\s*[:=]\s*['"`]([A-Za-z0-9._~+/=-]{16,})['"`]/i],
  ['signed URL credential', /[?&](?:X-Amz-Signature|sig|token|access_token)=[A-Za-z0-9%._-]{16,}/i]
];

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function md5(value) {
  return crypto.createHash('md5').update(value).digest('hex');
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function slugify(value) {
  return String(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function displayModelName(name) {
  return /^amazfit\b/i.test(name) ? name : `Amazfit ${name}`;
}

function loadProject(root) {
  return {
    root,
    appConfig: readJson(path.join(root, 'app.json')),
    packageJson: readJson(path.join(root, 'package.json')),
    deviceSupport: readJson(path.join(root, 'device-support.json'))
  };
}

function validateProject(appConfig, packageJson, deviceSupport) {
  assert.ok(appConfig && typeof appConfig === 'object', 'Missing app.json configuration');
  const app = appConfig.app || {};
  assert.ok(Number.isInteger(app.appId) && app.appId > 0, 'Invalid application ID in app.json');
  assert.ok(typeof app.appName === 'string' && app.appName.length > 0 && app.appName.trim() === app.appName, 'Invalid installed application name in app.json');
  assert.ok(app.version && typeof app.version.name === 'string' && /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(app.version.name), 'Invalid version name in app.json');
  assert.ok(Number.isInteger(app.version.code) && app.version.code > 0, 'Invalid numeric version code in app.json');
  assert.equal(packageJson.version, app.version.name, 'package.json version does not match app.json version');
  const locales = appConfig.i18n || {};
  assert.ok(Object.keys(locales).length > 0, 'Missing application localization in app.json');
  for (const [locale, entry] of Object.entries(locales)) {
    assert.equal(entry.appName, app.appName, `Incorrect localized application name in app.json (${locale})`);
  }

  assert.ok(deviceSupport && Array.isArray(deviceSupport.models) && deviceSupport.models.length > 0, 'Missing device-support.json models');
  const modelBySource = new Map();
  const modelIndex = new Map();
  deviceSupport.models.forEach((model, index) => {
    assert.ok(typeof model.name === 'string' && model.name.length > 0, 'Device model is missing a name');
    assert.ok(Number.isFinite(model.width) && model.width > 0, `Missing width for ${model.name}`);
    assert.ok(Array.isArray(model.sources) && model.sources.length > 0, `Missing device sources for ${model.name}`);
    assert.equal(typeof model.secondaryWidget, 'boolean', `Missing secondaryWidget capability for ${model.name}`);
    for (const source of model.sources) {
      assert.ok(Number.isInteger(source) && source > 0, `Invalid deviceSource ${source} in device-support.json`);
      assert.ok(!modelBySource.has(source), `Duplicate deviceSource ${source} in device-support.json`);
      modelBySource.set(source, { model, index });
    }
    modelIndex.set(model.name, index);
  });

  const targets = appConfig.targets || {};
  assert.ok(Object.keys(targets).length > 0, 'No targets configured in app.json');
  const configured = new Set();
  for (const [targetName, target] of Object.entries(targets)) {
    assert.ok(Array.isArray(target.platforms) && target.platforms.length > 0, `Target ${targetName} has no platforms`);
    assert.ok(Number.isFinite(target.designWidth) && target.designWidth > 0, `Target ${targetName} has no designWidth`);
    const secondary = Boolean(target.module && target.module['secondary-widget']);
    for (const platform of target.platforms) {
      const source = platform.deviceSource;
      assert.ok(Number.isInteger(source) && source > 0, `Invalid deviceSource in target ${targetName}`);
      assert.ok(!configured.has(source), `Duplicate configured deviceSource ${source}`);
      configured.add(source);
      const entry = modelBySource.get(source);
      assert.ok(entry, `Unknown deviceSource ${source} in app.json target ${targetName}`);
      assert.equal(entry.model.width, target.designWidth, `Target ${targetName} designWidth mismatch for deviceSource ${source}`);
      assert.equal(entry.model.secondaryWidget, secondary, `Target ${targetName} secondary-widget mismatch for deviceSource ${source}`);
    }
  }
  const expectedSources = [...modelBySource.keys()].sort((a, b) => a - b);
  const configuredSources = [...configured].sort((a, b) => a - b);
  assert.deepEqual(configuredSources, expectedSources, 'device-support.json and app.json targets do not declare the same device sources');

  return { modelBySource, modelIndex, expectedSources };
}

function buildPackagePlan({ appConfig, packageJson, deviceSupport, manifest }) {
  const validated = validateProject(appConfig, packageJson, deviceSupport);
  assert.ok(manifest && typeof manifest === 'object', 'Missing build manifest');
  assert.ok(Array.isArray(manifest.zpks) && manifest.zpks.length > 0, 'Build manifest has no device bundles');
  const app = appConfig.app;
  const appSlug = slugify(app.appName);
  assert.ok(appSlug, 'Application name cannot be converted to a filename slug');

  const seenZpkNames = new Set();
  const sourceOwner = new Map();
  const filenames = new Map();
  const packages = [];

  for (const zpk of manifest.zpks) {
    assert.ok(zpk && typeof zpk === 'object', 'Malformed build manifest entry');
    assert.ok(typeof zpk.name === 'string' && zpk.name.length > 0 && path.basename(zpk.name) === zpk.name, `Unsafe ZPK filename in manifest: ${zpk.name}`);
    assert.ok(!seenZpkNames.has(zpk.name), `Duplicate ZPK filename in build manifest: ${zpk.name}`);
    seenZpkNames.add(zpk.name);
    assert.ok(zpk.version && typeof zpk.version.name === 'string' && Number.isInteger(zpk.version.code), `Missing version for ${zpk.name}`);
    assert.equal(zpk.version.name, app.version.name, `Incorrect version name for ${zpk.name}`);
    assert.equal(zpk.version.code, app.version.code, `Incorrect version code for ${zpk.name}`);
    if (zpk.appType !== undefined) assert.equal(zpk.appType, app.appType, `Incorrect app type for ${zpk.name}`);
    assert.ok(typeof zpk.md5 === 'string' && /^[0-9a-f]{32}$/i.test(zpk.md5), `Invalid MD5 for ${zpk.name}`);
    assert.ok(Array.isArray(zpk.platforms) && zpk.platforms.length > 0, `ZPK ${zpk.name} has no platforms`);

    const sources = [];
    const bundleSeenSources = new Set();
    for (const platform of zpk.platforms) {
      assert.ok(platform && Number.isInteger(platform.deviceSource) && platform.deviceSource > 0, `Invalid deviceSource in ${zpk.name}`);
      const source = platform.deviceSource;
      assert.ok(!bundleSeenSources.has(source), `Duplicate deviceSource ${source} in ${zpk.name}`);
      assert.ok(!sourceOwner.has(source), `Duplicate deviceSource ${source} across device bundles (${sourceOwner.get(source)} and ${zpk.name})`);
      bundleSeenSources.add(source);
      sourceOwner.set(source, zpk.name);
      const entry = validated.modelBySource.get(source);
      assert.ok(entry, `Unknown deviceSource ${source} in ${zpk.name}`);
      sources.push(source);
    }
    const entries = sources.map(source => validated.modelBySource.get(source));
    const width = entries[0].model.width;
    const secondaryWidget = entries[0].model.secondaryWidget;
    assert.ok(entries.every(entry => entry.model.width === width), `Mixed screen widths in device bundle ${zpk.name}`);
    assert.ok(entries.every(entry => entry.model.secondaryWidget === secondaryWidget), `Mixed widget capabilities in device bundle ${zpk.name}`);

    const uniqueModels = new Map();
    for (const entry of entries) uniqueModels.set(entry.model.name, entry.model);
    const models = [...uniqueModels.values()].sort((a, b) => validated.modelIndex.get(a.name) - validated.modelIndex.get(b.name));
    const id = models.map(model => slugify(model.name)).sort().join('-');
    assert.ok(id && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id), `Invalid package identifier for ${zpk.name}`);
    const filename = `${appSlug}-${id}.zip`;
    const qrFilename = `${appSlug}-${id}-qr.png`;
    const collisionKey = filename.toLowerCase();
    if (filenames.has(collisionKey)) {
      throw new Error(`Distribution filename collision: ${filename} is generated by both ${filenames.get(collisionKey)} and ${zpk.name}`);
    }
    const zipNameKey = qrFilename.toLowerCase();
    if (filenames.has(zipNameKey)) throw new Error(`Distribution QR filename collision: ${qrFilename}`);
    filenames.set(collisionKey, zpk.name);
    filenames.set(zipNameKey, zpk.name);

    const sortedSources = [...sources].sort((a, b) => a - b);
    packages.push({
      id,
      models: models.map(model => displayModelName(model.name)),
      modelNames: models.map(model => model.name),
      deviceSources: sortedSources,
      filename,
      qrFilename,
      width,
      secondaryWidget,
      sourceZpk: zpk.name,
      sourceMd5: zpk.md5.toLowerCase(),
      minModelIndex: Math.min(...entries.map(entry => entry.index))
    });
  }

  const missing = validated.expectedSources.filter(source => !sourceOwner.has(source));
  assert.equal(missing.length, 0, `Missing deviceSource mapping(s) in build manifest: ${missing.join(', ')}`);
  assert.equal(sourceOwner.size, validated.expectedSources.length, 'Device source coverage mismatch');

  packages.sort((a, b) => a.minModelIndex - b.minModelIndex || a.id.localeCompare(b.id));
  return { validated, packages, manifest };
}

function validateArchiveEntries(outerZip, manifest) {
  validateManifestReferences(outerZip, manifest);
  const allowedZpks = new Set(manifest.zpks.map(zpk => zpk.name));
  const files = Object.keys(outerZip.files).filter(name => !outerZip.files[name].dir);
  assert.ok(files.includes('manifest.json'), 'Full release archive is missing manifest.json');
  for (const notice of ARCHIVE_LICENSE_FILES) {
    assert.ok(files.includes(notice), `Full release archive is missing license notice ${notice}`);
  }
  for (const file of files) {
    if (file.startsWith('licenses/') && file !== 'licenses/') continue;
    if (['manifest.json', ...ARCHIVE_LICENSE_FILES].includes(file)) continue;
    if (allowedZpks.has(file)) continue;
    throw new Error(`Full release archive contains unexpected or intermediate file: ${file}`);
  }
  for (const zpk of manifest.zpks) {
    assert.ok(files.includes(zpk.name), `Full release archive is missing ${zpk.name}`);
  }
}

function scanCredentialText(label, name, text, issues) {
  for (const [kind, pattern] of CREDENTIAL_PATTERNS) {
    const match = pattern.exec(text);
    if (match) issues.push(`${label}:${name} contains a possible ${kind}`);
  }
}

async function findEmbeddedCredentials(zip, label) {
  const issues = [];
  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    if (name.includes('\\') || name.includes('..') || name.startsWith('/')) {
      issues.push(`${label}:${name} has an unsafe archive path`);
    }
    if (FORBIDDEN_PATH.test(name)) issues.push(`${label}:${name} is a forbidden build or credential file`);
    if (!/\.(?:js|json|txt|md|html|css|svg|xml|csv|cfg|ini|ya?ml|env)$/i.test(name)) continue;
    const text = await entry.async('string');
    scanCredentialText(label, name, text, issues);
  }
  return issues;
}

async function loadZipChecked(buffer, label) {
  try {
    return await Zip.loadAsync(buffer, { checkCRC32: true });
  } catch (error) {
    throw new Error(`Invalid or corrupted ZIP archive (${label}): ${error.message}`);
  }
}

function validateIdentity(appJson, expected, label, requireLocalized) {
  assert.ok(appJson && appJson.app, `Missing app section in ${label}`);
  assert.equal(appJson.app.appId, expected.appId, `Incorrect application ID in ${label}: ${appJson.app.appId}`);
  assert.equal(appJson.app.appName, expected.appName, `Incorrect installed application name in ${label}: ${appJson.app.appName}`);
  assert.ok(appJson.app.version, `Missing version in ${label}`);
  assert.equal(appJson.app.version.name, expected.version.name, `Incorrect version name in ${label}: ${appJson.app.version.name}`);
  assert.equal(appJson.app.version.code, expected.version.code, `Incorrect version code in ${label}: ${appJson.app.version.code}`);
  assert.deepEqual(appJson.app.version, { name: expected.version.name, code: expected.version.code }, `Incorrect version metadata in ${label}`);
  const locales = appJson.i18n || {};
  for (const [locale, entry] of Object.entries(locales)) {
    assert.equal(entry.appName, expected.appName, `Incorrect localized application name in ${label} (${locale})`);
  }
  if (requireLocalized) {
    for (const locale of expected.appLocales) {
      assert.ok(locales[locale], `Missing localized application name in ${label} (${locale})`);
      assert.equal(locales[locale].appName, expected.appName, `Incorrect localized application name in ${label} (${locale})`);
    }
  }
  for (const [locale, entry] of Object.entries(locales)) {
    for (const widgetKey of ['app-widget', 'secondary-widget']) {
      const widgets = entry[widgetKey] && entry[widgetKey].widgets;
      if (Array.isArray(widgets)) {
        for (const widget of widgets) {
          if (widget.name !== undefined) assert.equal(widget.name, expected.appName, `Incorrect localized widget name in ${label} (${locale})`);
        }
      }
    }
  }
}

async function validateNestedPackage(zpkBuffer, expectedPackage, context) {
  const { appConfig, validated } = context;
  const app = appConfig.app;
  const label = expectedPackage.sourceZpk || expectedPackage.filename;
  assert.equal(md5(zpkBuffer), expectedPackage.sourceMd5, `Device manifest MD5 mismatch for ${label}`);
  const bundle = await loadZipChecked(zpkBuffer, label);
  const bundleFiles = Object.keys(bundle.files).filter(name => !bundle.files[name].dir);
  assert.ok(bundleFiles.includes('device.zip'), `Missing device.zip in ${label}`);
  assert.ok(bundleFiles.includes('app-side.zip'), `Missing app-side.zip in ${label}`);
  const extraBundleFiles = bundleFiles.filter(name => !['device.zip', 'app-side.zip'].includes(name));
  if (extraBundleFiles.length > 0) {
    throw new Error(`Unexpected file(s) in device package ${label}: ${extraBundleFiles.join(', ')}`);
  }

  const deviceBuffer = await bundle.file('device.zip').async('nodebuffer');
  const appSideBuffer = await bundle.file('app-side.zip').async('nodebuffer');
  const deviceZip = await loadZipChecked(deviceBuffer, `${label}/device.zip`);
  const appSideZip = await loadZipChecked(appSideBuffer, `${label}/app-side.zip`);

  const credentialIssues = [
    ...await findEmbeddedCredentials(deviceZip, `${label}:device.zip`),
    ...await findEmbeddedCredentials(appSideZip, `${label}:app-side.zip`)
  ];
  if (credentialIssues.length > 0) throw new Error(`Embedded credential or forbidden file detected: ${credentialIssues.join('; ')}`);

  const appSideFiles = Object.keys(appSideZip.files).filter(name => !appSideZip.files[name].dir);
  for (const required of REQUIRED_APP_SIDE_FILES) {
    assert.ok(appSideFiles.includes(required), `Missing ${required} in app-side.zip of ${label}`);
  }
  const extraAppSide = appSideFiles.filter(name => !REQUIRED_APP_SIDE_FILES.includes(name));
  if (extraAppSide.length > 0) throw new Error(`Unexpected file(s) in app-side.zip of ${label}: ${extraAppSide.join(', ')}`);
  let appSideApp;
  try {
    appSideApp = JSON.parse(await appSideZip.file('app.json').async('string'));
  } catch (error) {
    throw new Error(`Invalid app.json in app-side.zip of ${label}: ${error.message}`);
  }
  validateIdentity(appSideApp, {
    appId: app.appId,
    appName: app.appName,
    version: app.version,
    appLocales: Object.keys(appConfig.i18n || {})
  }, `${label}/app-side.zip app.json`, false);
  assert.ok((await appSideZip.file('app-side.js').async('string')).trim().length > 0, `Empty app-side.js in ${label}`);
  assert.ok((await appSideZip.file('setting.js').async('string')).trim().length > 0, `Empty setting.js in ${label}`);

  for (const required of ['app.json', ...REQUIRED_DEVICE_FILES]) {
    assert.ok(deviceZip.file(required) && !deviceZip.files[required].dir, `Missing ${required} in device.zip of ${label}`);
  }
  let deviceApp;
  try {
    deviceApp = JSON.parse(await deviceZip.file('app.json').async('string'));
  } catch (error) {
    throw new Error(`Invalid app.json in device.zip of ${label}: ${error.message}`);
  }
  validateIdentity(deviceApp, {
    appId: app.appId,
    appName: app.appName,
    version: app.version,
    appLocales: Object.keys(appConfig.i18n || {})
  }, `${label}/device.zip app.json`, true);

  assert.ok(Array.isArray(deviceApp.platforms) && deviceApp.platforms.length > 0, `Missing platforms in device.zip of ${label}`);
  const packagedSources = deviceApp.platforms.map(platform => platform.deviceSource);
  assert.ok(Number.isInteger(packagedSources[0]), `Invalid deviceSource in device.zip of ${label}`);
  assert.equal(new Set(packagedSources).size, packagedSources.length, `Duplicate deviceSource in device.zip of ${label}`);
  const expectedSources = [...expectedPackage.deviceSources].sort((a, b) => a - b);
  assert.deepEqual([...packagedSources].sort((a, b) => a - b), expectedSources, `Device sources in device.zip do not match manifest for ${label}`);

  const selected = expectedPackage.deviceSources.map(source => validated.modelBySource.get(source));
  assert.ok(selected.every(Boolean), `Unknown packaged deviceSource in ${label}`);
  const width = selected[0].model.width;
  const secondaryWidget = selected[0].model.secondaryWidget;
  assert.ok(selected.every(entry => entry.model.width === width && entry.model.secondaryWidget === secondaryWidget), `Mixed device capabilities in ${label}`);
  assert.equal(deviceApp.designWidth, width, `Incorrect designWidth in ${label}`);
  assert.ok(deviceApp.module && deviceApp.module['app-widget'] && Array.isArray(deviceApp.module['app-widget'].widgets), `Missing quick card registration in ${label}`);
  for (const widget of deviceApp.module['app-widget'].widgets) {
    assert.equal(widget.name, app.appName, `Incorrect widget name in ${label}`);
  }
  assert.equal(Boolean(deviceApp.module && deviceApp.module['secondary-widget']), secondaryWidget, `Incorrect secondary-widget registration in ${label}`);
  if (secondaryWidget) {
    assert.ok(deviceZip.file('secondary-widget/index.js'), `Missing secondary-widget/index.js in ${label}`);
    assert.ok(Array.isArray(deviceApp.module['secondary-widget'].widgets), `Missing secondary widget registration in ${label}`);
    for (const widget of deviceApp.module['secondary-widget'].widgets) {
      assert.equal(widget.name, app.appName, `Incorrect secondary widget name in ${label}`);
    }
  } else {
    assert.ok(!deviceZip.file('secondary-widget/index.js'), `Unsupported secondary widget bundled in ${label}`);
  }

  for (const rootFile of ['assets/home-food.png', 'assets/home-flame.png', 'assets/home-exercise.png']) {
    assert.ok(deviceZip.file(rootFile), `Missing ${rootFile} in ${label}`);
  }
  for (let i = 0; i <= 100; i++) {
    assert.ok(deviceZip.file(`assets/home-rings/${i}.png`), `Missing home summary ring ${i} in ${label}`);
  }
  for (const color of ['00b8ed', 'a570f6', 'ffad43']) {
    for (let i = 0; i <= 100; i++) {
      assert.ok(deviceZip.file(`assets/rings/${color}-${i}.png`), `Missing ring asset ${color}-${i} in ${label}`);
    }
  }
  const food = await deviceZip.file('page/food.js').async('string');
  assert.ok(food.includes('home-rings/') && food.includes('food.today'), `Missing quick-card integration in ${label}`);
  assert.ok(!/\.strokeCircle\(|\.strokeArc\(/.test(food), `Unexpected stroke drawing in ${label}`);
  const home = await deviceZip.file('page/index.js').async('string');
  assert.ok(home.includes('page/food') && !home.includes('1139582'), `Unexpected home route in ${label}`);
  const card = await deviceZip.file('app-widget/index.js').async('string');
  assert.ok(card.includes('dailyEnergy') && card.includes('Cached today'), `Missing summary quick card in ${label}`);

  const ringBytes = await deviceZip.file('assets/home-rings/0.png').async('nodebuffer');
  const ringWidth = ringBytes[0] === 137 ? ringBytes.readUInt32BE(16) : ringBytes.readUInt16LE(14);
  const expectedRingWidth = Math.ceil(152 * width / 480);
  assert.ok(Math.abs(ringWidth - expectedRingWidth) <= 1, `Incorrect resized ring width in ${label}: ${ringWidth}, expected ${expectedRingWidth}`);
  return { deviceApp, appSideApp, bundleFiles };
}

function resolveInputArchive(root, version, supplied) {
  return resolveDistributionInput(root, version, supplied);
}

function releaseBaseUrls(repository, releaseTag) {
  const repoPath = String(repository)
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  assert.ok(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repoPath), `Invalid GitHub repository: ${repository}`);
  assert.ok(/^[A-Za-z0-9._-]+$/.test(releaseTag), `Invalid release tag: ${releaseTag}`);
  return {
    repository: repoPath,
    releaseTag,
    downloadBase: `https://github.com/${repoPath}/releases/download/${releaseTag}`,
    installBase: `${INSTALL_SCHEME}github.com/${repoPath}/releases/download/${releaseTag}`
  };
}

function installationMarkdown(distribution, qrRelativeDir = DEFAULT_QR_DOC_DIR.replace(/\\/g, '/')) {
  const lines = [];
  lines.push(README_BEGIN);
  lines.push('');
  lines.push('### Installation QR codes (experimental GitHub hosting)');
  lines.push('');
  lines.push('> **Status:** downloading these packages from GitHub and checking their SHA-256 hashes has been verified.');
  lines.push('> Scanning a GitHub-hosted `zpkd1://` QR through the **Zepp** Developer Mode scanner has **not yet been confirmed on hardware**.');
  lines.push('> Local Wi-Fi Zeus preview remains the hardware-tested installation method. Do not treat GitHub QR installation as confirmed until it has been tested through Zepp.');
  lines.push('');
  lines.push('To install:');
  lines.push('');
  lines.push('1. In the Zepp app, enable **Developer Mode**: **Profile → Settings → About** and tap the Zepp icon 7 times in a row until a pop-up appears.');
  lines.push('2. Open **Profile → your paired watch → Developer Mode** (scroll to the bottom of the device page), then tap the scan icon / **+ → Scan**.');
  lines.push('3. Make sure your watch is connected to Zepp, then scan the QR code for your watch family below.');
  lines.push('4. Confirm **Install** and wait for the watch app and phone-side service to transfer.');
  lines.push('5. For calorie/nutrition sync, install [Health Bridge Public](https://github.com/Farmfield/Health-Bridge-Public) and pair it in Food Log settings.');
  lines.push('');
  lines.push('QR codes are generated locally by the release tooling and point only to version-specific GitHub Release package URLs. They contain no tracking parameters, signed URLs or pairing tokens.');
  lines.push('');
  for (const pkg of distribution.packages) {
    const title = pkg.models.join(' / ');
    const label = pkg.models.join(', ');
    lines.push('<details>');
    lines.push(`<summary><strong>${title}</strong> — ${pkg.models.length === 1 ? 'one watch family' : `${pkg.models.length} watch families share this package`} (${pkg.size.toLocaleString('en-US')} bytes)</summary>`);
    lines.push('');
    lines.push(`![${distribution.appName} installation QR for ${label}](${qrRelativeDir}/${pkg.qrFilename})`);
    lines.push('');
    if (pkg.models.length > 1) lines.push(`**Supported models:** ${label}`);
    if (pkg.models.length > 1) lines.push('');
    lines.push(`- Direct package download: [${pkg.filename}](${pkg.downloadUrl})`);
    lines.push(`- Package SHA-256: \`${pkg.sha256}\``);
    lines.push(`- QR payload: \`${pkg.installUrl}\``);
    lines.push('- Includes the watch app, phone-side Zepp service and settings page. No pairing token is included.');
    lines.push('');
    lines.push('</details>');
    lines.push('');
  }
  lines.push(`Machine-readable release manifest: [distribution.json](https://github.com/${distribution.repository}/releases/download/${distribution.releaseTag}/distribution.json) · Checksums: [SHA256SUMS.txt](https://github.com/${distribution.repository}/releases/download/${distribution.releaseTag}/SHA256SUMS.txt)`);
  lines.push('');
  lines.push(README_END);
  return lines.join('\n');
}

function updateReadmeInstallation(readmePath, markdown) {
  if (!fs.existsSync(readmePath)) return false;
  const current = fs.readFileSync(readmePath, 'utf8');
  const start = current.indexOf(README_BEGIN);
  const end = current.indexOf(README_END);
  if (start === -1 || end === -1 || end < start) return false;
  const next = current.slice(0, start) + markdown + current.slice(end + README_END.length);
  fs.writeFileSync(readmePath, next);
  return true;
}

function copyFile(source, destination) {
  assert.ok(fs.existsSync(source), `Required distribution file not found: ${source}`);
  fs.copyFileSync(source, destination);
}

function listFilesRecursive(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFilesRecursive(full, base));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

function listDistributionFiles(dir) {
  return listFilesRecursive(dir).filter(name => name !== OWNERSHIP_MARKER);
}

async function buildDistribution(options = {}) {
  const root = fs.realpathSync.native(path.resolve(options.root || path.join(__dirname, '..', '..')));
  const project = loadProject(root);
  const validated = validateProject(project.appConfig, project.packageJson, project.deviceSupport);
  const app = project.appConfig.app;
  const version = app.version.name;
  const inputPath = resolveInputArchive(root, version, options.input);
  const repository = options.repository || DEFAULT_REPOSITORY;
  const releaseTag = options.tag || `v${version}`;
  assert.equal(releaseTag, `v${version}`, `Distribution release tag ${releaseTag} must match application version v${version}`);
  const generatedAt = options.generatedAt || new Date().toISOString();
  assert.ok(!Number.isNaN(Date.parse(generatedAt)), 'Invalid generation timestamp');
  const base = releaseBaseUrls(repository, releaseTag);
  const logger = typeof options.logger === 'function' ? options.logger : () => {};

  const outerBuffer = fs.readFileSync(inputPath);
  const inputSha256 = sha256(outerBuffer);
  logger(`Using distribution input: ${inputPath} (SHA-256 ${inputSha256})`);
  const outerZip = await loadZipChecked(outerBuffer, path.basename(inputPath));
  assert.ok(outerZip.file('manifest.json'), 'Distribution input must be a multi-device .zab archive containing manifest.json');
  let manifest;
  try {
    manifest = JSON.parse(await outerZip.file('manifest.json').async('string'));
  } catch (error) {
    throw new Error(`Invalid manifest.json in distribution archive: ${error.message}`);
  }
  const archiveFilename = path.basename(inputPath);
  assert.ok(/\.zab$/i.test(archiveFilename), 'Distribution archive must use the .zab extension');
  validateArchiveEntries(outerZip, manifest);
  const plan = buildPackagePlan({
    appConfig: project.appConfig,
    packageJson: project.packageJson,
    deviceSupport: project.deviceSupport,
    manifest
  });
  const context = { appConfig: project.appConfig, validated };
  const expectedQrEntries = new Map(plan.packages.map(pkg => [pkg.qrFilename, `${base.installBase}/${pkg.filename}`]));

  const outInfo = await inspectOutputDirectory({
    root,
    target: options.outDir || DEFAULT_OUT_DIR,
    kind: 'distribution',
    appId: app.appId,
    inputPath,
    verifyExistingDistribution: existingDir => verifyDistribution({ root, dir: existingDir, skipReadmeCheck: true })
  });
  const qrEnabled = options.qrDocDir !== null && options.qrDocDir !== false;
  const qrInfo = qrEnabled
    ? await inspectOutputDirectory({
      root,
      target: options.qrDocDir || DEFAULT_QR_DOC_DIR,
      kind: 'qr-images',
      appId: app.appId,
      inputPath,
      expectedQrEntries
    })
    : null;

  const stamp = `${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const staging = path.join(path.dirname(outInfo.path), `.${path.basename(outInfo.path)}.tmp-${stamp}`);
  const qrStaging = qrInfo
    ? path.join(path.dirname(qrInfo.path), `.${path.basename(qrInfo.path)}.tmp-${stamp}`)
    : null;
  fs.mkdirSync(path.dirname(staging), { recursive: true });
  fs.rmSync(staging, { recursive: true, force: true });
  fs.mkdirSync(staging, { recursive: true });
  if (qrStaging) {
    fs.mkdirSync(path.dirname(qrStaging), { recursive: true });
    fs.rmSync(qrStaging, { recursive: true, force: true });
    fs.mkdirSync(qrStaging, { recursive: true });
  }

  try {
    copyFile(inputPath, path.join(staging, archiveFilename));

    const packages = [];
    const qrBuffers = new Map();
    for (const pkg of plan.packages) {
      const zpkBuffer = await outerZip.file(pkg.sourceZpk).async('nodebuffer');
      assert.equal(md5(zpkBuffer), pkg.sourceMd5, `Build manifest MD5 mismatch for ${pkg.sourceZpk}`);
      await validateNestedPackage(zpkBuffer, pkg, context);
      fs.writeFileSync(path.join(staging, pkg.filename), zpkBuffer);

      const downloadUrl = `${base.downloadBase}/${pkg.filename}`;
      const installUrl = `${base.installBase}/${pkg.filename}`;
      const qrPng = await renderQrPng(installUrl, { scale: 10, margin: 4, level: 'L' });
      const decoded = await decodeQrPng(qrPng);
      assert.equal(decoded.data, installUrl, `Generated QR payload mismatch for ${pkg.filename}`);
      fs.writeFileSync(path.join(staging, pkg.qrFilename), qrPng);
      qrBuffers.set(pkg.qrFilename, qrPng);

      packages.push({
        id: pkg.id,
        models: pkg.models,
        deviceSources: pkg.deviceSources,
        filename: pkg.filename,
        downloadUrl,
        installUrl,
        qrFilename: pkg.qrFilename,
        size: zpkBuffer.length,
        sha256: sha256(zpkBuffer)
      });
    }

    for (const [source, destination] of DISTRIBUTION_DOC_FILES) {
      copyFile(path.join(root, source), path.join(staging, destination));
    }

    const distribution = {
      schemaVersion: SCHEMA_VERSION,
      appId: app.appId,
      appName: app.appName,
      version,
      versionCode: app.version.code,
      generatedAt,
      releaseTag: base.releaseTag,
      repository: base.repository,
      archive: {
        filename: archiveFilename,
        size: outerBuffer.length,
        sha256: inputSha256
      },
      packages
    };
    fs.writeFileSync(path.join(staging, 'distribution.json'), `${JSON.stringify(distribution, null, 2)}\n`);

    const checksumLines = [];
    for (const name of listDistributionFiles(staging).filter(name => name !== 'SHA256SUMS.txt').sort()) {
      checksumLines.push(`${sha256(fs.readFileSync(path.join(staging, name)))}  ${name}`);
    }
    fs.writeFileSync(path.join(staging, 'SHA256SUMS.txt'), `${checksumLines.join('\n')}\n`);

    // Complete verification of the staged distribution before touching any previous output.
    writeOwnershipMarker(staging, { kind: 'distribution', appId: app.appId, version });
    await verifyDistribution({ root, dir: staging, skipReadmeCheck: true });

    if (qrStaging) {
      for (const [name, buffer] of qrBuffers) {
        fs.writeFileSync(path.join(qrStaging, name), buffer);
        const decoded = await decodeQrPng(fs.readFileSync(path.join(qrStaging, name)));
        assert.equal(decoded.data, expectedQrEntries.get(name), `Staged QR payload mismatch for ${name}`);
      }
      writeOwnershipMarker(qrStaging, { kind: 'qr-images', appId: app.appId, version });
    }

    const readmePath = path.join(root, 'README.md');
    let readmeUpdate = null;
    if (options.updateReadme !== false && fs.existsSync(readmePath)) {
      const current = fs.readFileSync(readmePath, 'utf8');
      const start = current.indexOf(README_BEGIN);
      const end = current.indexOf(README_END);
      if (start !== -1 && end > start) {
        readmeUpdate = {
          path: readmePath,
          previous: current,
          next: current.slice(0, start) + installationMarkdown(distribution) + current.slice(end + README_END.length)
        };
      }
    }

    const replacements = [{ target: outInfo.path, staging }];
    if (qrInfo && qrStaging) replacements.push({ target: qrInfo.path, staging: qrStaging });
    await commitDirectoryReplacements(replacements, {
      afterInstall: async () => {
        if (!readmeUpdate) return;
        try {
          fs.writeFileSync(readmeUpdate.path, readmeUpdate.next);
        } catch (error) {
          try { fs.writeFileSync(readmeUpdate.path, readmeUpdate.previous); } catch {}
          throw error;
        }
      }
    });
    return { root, inputPath, inputSha256, outDir: outInfo.path, qrDocDir: qrInfo ? qrInfo.path : null, distribution, plan };
  } catch (error) {
    fs.rmSync(staging, { recursive: true, force: true });
    if (qrStaging) fs.rmSync(qrStaging, { recursive: true, force: true });
    throw error;
  }
}

async function verifyDistribution(options = {}) {
  const root = path.resolve(options.root || path.join(__dirname, '..', '..'));
  const dir = path.resolve(root, options.dir || DEFAULT_OUT_DIR);
  const project = loadProject(root);
  validateProject(project.appConfig, project.packageJson, project.deviceSupport);
  const app = project.appConfig.app;
  assert.ok(fs.existsSync(dir), `Distribution directory not found: ${dir}`);
  const distributionPath = path.join(dir, 'distribution.json');
  assert.ok(fs.existsSync(distributionPath), 'Missing distribution.json');
  const distribution = readJson(distributionPath);
  assert.equal(distribution.schemaVersion, SCHEMA_VERSION, 'Unsupported distribution schemaVersion');
  assert.equal(distribution.appId, app.appId, 'distribution.json appId mismatch');
  assert.equal(distribution.appName, app.appName, 'distribution.json appName mismatch');
  assert.equal(distribution.version, app.version.name, 'distribution.json version mismatch');
  assert.equal(distribution.versionCode, app.version.code, 'distribution.json versionCode mismatch');
  assert.ok(typeof distribution.generatedAt === 'string' && !Number.isNaN(Date.parse(distribution.generatedAt)), 'distribution.json missing generation time');
  assert.equal(distribution.releaseTag, `v${distribution.version}`, 'distribution.json must use a version-specific release tag');
  assert.ok(Array.isArray(distribution.packages) && distribution.packages.length > 0, 'distribution.json has no packages');
  if (lstatSafe(path.join(dir, OWNERSHIP_MARKER))) {
    await validateOwnershipMarker(dir, { kind: 'distribution', appId: distribution.appId, version: distribution.version });
  }

  const archivePath = path.join(dir, distribution.archive.filename);
  assert.ok(fs.existsSync(archivePath), `Missing full release archive ${distribution.archive.filename}`);
  const archiveBuffer = fs.readFileSync(archivePath);
  assert.equal(archiveBuffer.length, distribution.archive.size, 'Full release archive size mismatch');
  assert.equal(sha256(archiveBuffer), distribution.archive.sha256, 'Full release archive SHA-256 mismatch');
  const outerZip = await loadZipChecked(archiveBuffer, distribution.archive.filename);
  assert.ok(outerZip.file('manifest.json'), 'Full release archive missing manifest.json');
  const manifest = JSON.parse(await outerZip.file('manifest.json').async('string'));
  validateArchiveEntries(outerZip, manifest);
  const plan = buildPackagePlan({
    appConfig: project.appConfig,
    packageJson: project.packageJson,
    deviceSupport: project.deviceSupport,
    manifest
  });
  assert.equal(plan.packages.length, distribution.packages.length, 'distribution.json package count mismatch');
  const expectedBase = releaseBaseUrls(distribution.repository, distribution.releaseTag);
  const context = { appConfig: project.appConfig, validated: plan.validated };
  const expectedFiles = new Set(['distribution.json', 'SHA256SUMS.txt', distribution.archive.filename]);

  for (const planned of plan.packages) {
    const entry = distribution.packages.find(item => item.id === planned.id);
    assert.ok(entry, `distribution.json is missing package ${planned.id}`);
    assert.deepEqual(entry.models, planned.models, `Model list mismatch for ${planned.id}`);
    assert.deepEqual(entry.deviceSources, planned.deviceSources, `Device source mapping mismatch for ${planned.id}`);
    assert.equal(entry.filename, planned.filename, `Filename mismatch for ${planned.id}`);
    assert.equal(entry.qrFilename, planned.qrFilename, `QR filename mismatch for ${planned.id}`);
    assert.equal(entry.downloadUrl, `${expectedBase.downloadBase}/${planned.filename}`, `Unexpected downloadUrl for ${planned.id}`);
    assert.equal(entry.installUrl, `${expectedBase.installBase}/${planned.filename}`, `Unexpected installUrl for ${planned.id}`);
    assert.ok(entry.installUrl.startsWith(INSTALL_SCHEME), `QR payload must use ${INSTALL_SCHEME}`);
    assert.ok(!/[?&]/.test(entry.installUrl) && !/X-Amz|Expires|Signature/i.test(entry.installUrl), `Install URL must not contain temporary signed parameters: ${planned.id}`);
    const packagePath = path.join(dir, planned.filename);
    assert.ok(fs.existsSync(packagePath), `Missing package ${planned.filename}`);
    const packageBuffer = fs.readFileSync(packagePath);
    assert.equal(packageBuffer.length, entry.size, `Size mismatch for ${planned.filename}`);
    assert.equal(sha256(packageBuffer), entry.sha256, `SHA-256 mismatch for ${planned.filename}`);
    assert.equal(md5(packageBuffer), planned.sourceMd5, `Extracted package does not match source ZPK for ${planned.filename}`);
    assert.equal(Buffer.compare(packageBuffer, await outerZip.file(planned.sourceZpk).async('nodebuffer')), 0, `Package bytes are not an unchanged extraction of ${planned.sourceZpk}`);
    await validateNestedPackage(packageBuffer, planned, context);
    const qrPath = path.join(dir, planned.qrFilename);
    assert.ok(fs.existsSync(qrPath), `Missing QR image ${planned.qrFilename}`);
    const decoded = await decodeQrPng(fs.readFileSync(qrPath));
    assert.equal(decoded.data, entry.installUrl, `Decoded QR payload mismatch for ${planned.qrFilename}`);
    assert.ok(decoded.width >= 300 && decoded.height >= 300, `QR image too small for reliable scanning: ${planned.qrFilename}`);
    expectedFiles.add(planned.qrFilename);
    expectedFiles.add(planned.filename);
  }
  for (const [source, destination] of DISTRIBUTION_DOC_FILES) {
    const pathInDir = path.join(dir, destination);
    assert.ok(fs.existsSync(pathInDir), `Missing distribution document ${destination}`);
    assert.equal(sha256(fs.readFileSync(path.join(root, source))), sha256(fs.readFileSync(pathInDir)), `Distribution document is out of date: ${destination}`);
    expectedFiles.add(destination);
  }

  const actualFiles = listFilesRecursive(dir).filter(file => file !== OWNERSHIP_MARKER);
  for (const file of actualFiles) assert.ok(expectedFiles.has(file), `Unexpected file in distribution output: ${file}`);
  for (const file of expectedFiles) assert.ok(actualFiles.includes(file), `Missing expected distribution file: ${file}`);

  const checksumPath = path.join(dir, 'SHA256SUMS.txt');
  assert.ok(fs.existsSync(checksumPath), 'Missing SHA256SUMS.txt');
  const checksumEntries = new Map();
  for (const line of fs.readFileSync(checksumPath, 'utf8').trim().split(/\r?\n/)) {
    if (!line) continue;
    const match = /^([0-9a-f]{64})  (.+)$/.exec(line);
    assert.ok(match, `Malformed SHA256SUMS line: ${line}`);
    assert.ok(!checksumEntries.has(match[2]), `Duplicate SHA256SUMS entry: ${match[2]}`);
    checksumEntries.set(match[2], match[1]);
  }
  for (const file of expectedFiles) {
    if (file === 'SHA256SUMS.txt') continue;
    assert.ok(checksumEntries.has(file), `SHA256SUMS.txt is missing ${file}`);
    assert.equal(checksumEntries.get(file), sha256(fs.readFileSync(path.join(dir, file))), `SHA256SUMS mismatch for ${file}`);
  }
  for (const file of checksumEntries.keys()) assert.ok(expectedFiles.has(file), `SHA256SUMS.txt lists unexpected file ${file}`);

  const readmePath = path.join(root, 'README.md');
  if (!options.skipReadmeCheck && fs.existsSync(readmePath)) {
    const readme = fs.readFileSync(readmePath, 'utf8');
    if (readme.includes(README_BEGIN) && readme.includes(README_END)) {
      const start = readme.indexOf(README_BEGIN);
      const end = readme.indexOf(README_END);
      assert.equal(readme.slice(start, end + README_END.length), installationMarkdown(distribution), 'README installation QR block is out of date; run npm run distribution');
    }
  }

  const remoteResults = [];
  if (options.remote) {
    const results = await verifyRemoteRelease({
      root,
      dir,
      distribution,
      fetchImpl: options.fetchImpl,
      sleep: options.sleep,
      attempts: options.attempts,
      delayMs: options.delayMs,
      timeoutMs: options.timeoutMs,
      maxBytes: options.maxBytes,
      apiBaseUrl: options.apiBaseUrl,
      allowedLegacyAssets: options.allowedLegacyAssets
    });
    remoteResults.push(...results);
  }
  return { distribution, dir, remoteResults };
}

module.exports = {
  SCHEMA_VERSION,
  DEFAULT_REPOSITORY,
  DEFAULT_OUT_DIR,
  DEFAULT_QR_DOC_DIR,
  INSTALL_SCHEME,
  README_BEGIN,
  README_END,
  sha256,
  md5,
  slugify,
  displayModelName,
  loadProject,
  validateProject,
  buildPackagePlan,
  validateArchiveEntries,
  findEmbeddedCredentials,
  validateNestedPackage,
  resolveInputArchive,
  releaseBaseUrls,
  installationMarkdown,
  updateReadmeInstallation,
  buildDistribution,
  verifyDistribution,
  verifyRemotePackage,
  fetchWithRedirects,
  fetchWithRetries,
  listFilesRecursive,
  listDistributionFiles,
  OWNERSHIP_MARKER
};
