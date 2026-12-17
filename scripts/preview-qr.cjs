// Preload with node -r to save the CLI's installation QR as an image.
const fs = require('node:fs');
const path = require('node:path');
const terminal = require('qrcode-terminal');
const original = terminal.generate;
terminal.generate = function(input, opts, callback) {
  require('child_process').execFileSync(process.execPath,[path.join(__dirname,'verify-package.cjs'),'--preview'],{cwd:path.resolve(__dirname,'..'),stdio:'inherit'});
  fs.writeFileSync(path.resolve('preview-url.txt'),input);
  const { renderQrPng } = require('./lib/qr.cjs');
  renderQrPng(input).then(buffer =>
    fs.promises.writeFile(path.resolve('install-qr.png'), buffer)).then(() => {
    fs.writeFileSync(path.resolve('preview-payload.json'), JSON.stringify({
      url: input,
      generatedAt: new Date().toISOString(),
      version: require('../app.json').app.version
    }, null, 2));
  }).catch(console.error);
  return original.call(this,input,opts,callback);
};
