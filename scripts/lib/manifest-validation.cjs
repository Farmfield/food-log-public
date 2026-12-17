const path = require('node:path');

// Zeus build manifests may carry references into files bundled in the archive.
// Reject a manifest reference whose archive entry is missing, especially a
// dangling intermediate-product reference left behind after stripping the file.
function validateManifestReferences(zip, manifest) {
  const bundleInfo = manifest && manifest.bundleInfo;
  if (!bundleInfo || !Object.prototype.hasOwnProperty.call(bundleInfo, 'csc')) return;
  const reference = bundleInfo.csc;
  if (typeof reference !== 'string' || reference.length === 0 || path.isAbsolute(reference) || reference.split(/[\\/]/).includes('..')) {
    throw new Error(`Invalid manifest bundleInfo.csc reference: ${JSON.stringify(reference)}`);
  }
  const normalized = reference.replace(/^\.\//, '').replace(/\\/g, '/');
  const present = Boolean(zip.file(reference) || zip.file(normalized));
  if (!present) throw new Error(`Manifest references missing intermediate file: ${reference}`);
}

module.exports = { validateManifestReferences };
