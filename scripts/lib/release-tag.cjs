const assert = require('node:assert/strict');

function expectedReleaseTag(appConfig) {
  assert.ok(appConfig && appConfig.app && appConfig.app.version && typeof appConfig.app.version.name === 'string', 'Missing application version in app.json');
  return `v${appConfig.app.version.name}`;
}

function validateReleaseTag(appConfig, inputTag) {
  const expected = expectedReleaseTag(appConfig);
  if (inputTag === undefined || inputTag === null || inputTag === '') return expected;
  if (typeof inputTag !== 'string' || !/^[A-Za-z0-9._-]+$/.test(inputTag)) {
    throw new Error(`Invalid release tag: ${JSON.stringify(inputTag)}`);
  }
  if (inputTag !== expected) {
    throw new Error(`Release tag ${inputTag} does not match app.json version ${appConfig.app.version.name} (expected ${expected})`);
  }
  return inputTag;
}

function validateApplicationIdentity(appConfig, taggedConfig, label = 'tagged app.json') {
  assert.ok(taggedConfig && taggedConfig.app, `Missing app section in ${label}`);
  assert.equal(taggedConfig.app.appId, appConfig.app.appId, `Application ID in ${label} does not match app.json`);
  assert.equal(taggedConfig.app.appName, appConfig.app.appName, `Installed application name in ${label} does not match app.json`);
  assert.equal(taggedConfig.app.version && taggedConfig.app.version.name, appConfig.app.version.name, `Version name in ${label} does not match app.json`);
  assert.equal(taggedConfig.app.version && taggedConfig.app.version.code, appConfig.app.version.code, `Version code in ${label} does not match app.json`);
}

module.exports = { expectedReleaseTag, validateReleaseTag, validateApplicationIdentity };
