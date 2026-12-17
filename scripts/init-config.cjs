// Creates a local helper-config.js from the committed example when missing.
// The real pairing token is never committed.
const fs = require('fs');
const path = require('path');

const dir = path.resolve(__dirname, '../app-side');
const target = path.join(dir, 'helper-config.js');
const example = path.join(dir, 'helper-config.example.js');

if (!fs.existsSync(target)) {
  fs.copyFileSync(example, target);
  console.log('Created app-side/helper-config.js from helper-config.example.js');
  console.log('Replace HELPER_TOKEN with the token from the paired Health Bridge build.');
}
