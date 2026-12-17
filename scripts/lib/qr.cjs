// Local QR generation and decoding. No external service or network access.
const QRCode = require('qrcode-terminal/vendor/QRCode');
const QRErrorCorrectLevel = require('qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel');
const sharp = require('sharp');
const jsQR = require('jsqr');

function createQrMatrix(input, level = 'L') {
  if (typeof input !== 'string' || input.length === 0) throw new Error('QR payload must be a non-empty string');
  const correctLevel = QRErrorCorrectLevel[level] || QRErrorCorrectLevel.L;
  const code = new QRCode(-1, correctLevel);
  code.addData(input);
  code.make();
  const size = code.getModuleCount();
  const modules = Array.from({ length: size }, (_, y) =>
    Array.from({ length: size }, (_, x) => Boolean(code.isDark(y, x))));
  return { size, modules };
}

async function renderQrPng(input, options = {}) {
  const scale = options.scale ?? 10;
  const margin = options.margin ?? 4;
  if (!Number.isInteger(scale) || scale < 1) throw new Error('QR scale must be a positive integer');
  if (!Number.isInteger(margin) || margin < 4) throw new Error('QR margin must be at least 4 modules');
  const { size, modules } = createQrMatrix(input, options.level || 'L');
  let rects = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (modules[y][x]) rects += `<rect x="${x + margin}" y="${y + margin}" width="1" height="1"/>`;
    }
  }
  const dimension = (size + margin * 2) * scale;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${dimension}" height="${dimension}" viewBox="0 0 ${size + margin * 2} ${size + margin * 2}"><rect width="100%" height="100%" fill="white"/><g fill="black">${rects}</g></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function decodeQrPng(buffer) {
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const rgba = new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);
  const decoded = jsQR(rgba, info.width, info.height);
  if (!decoded) throw new Error('QR image could not be decoded');
  return { data: decoded.data, width: info.width, height: info.height };
}

module.exports = { createQrMatrix, renderQrPng, decodeQrPng };
