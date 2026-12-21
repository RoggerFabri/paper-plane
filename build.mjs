// Bundles src/ into one classic script and assembles dist/ for ares-package.
// COLLECTOR=http://host:8787 sends telemetry to scripts/collector.mjs; COLLECTOR= (empty) turns it off.
// Default: this machine's 192.168.x.x address, so dev builds on the TV report back.
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import zlib from 'node:zlib';
import { appVersion } from './scripts/app-version.mjs';

function lanAddress() {
  for (const addrs of Object.values(os.networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family === 'IPv4' && !a.internal && a.address.startsWith('192.168.')) return a.address;
    }
  }
  return null;
}

// Minimal RGBA PNG encoder, so the icon needs no image tooling.
function png(w, h, pixel) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) raw.set(pixel(x, y), y * (w * 4 + 1) + 1 + x * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Icon: a white paper-plane dart on a dusk gradient.
function icon(x, y) {
  const inTri = (px, py, a, b, c) => {
    const s = (p, q, r) => (p[0] - r[0]) * (q[1] - r[1]) - (q[0] - r[0]) * (p[1] - r[1]);
    const d1 = s([px, py], a, b); const d2 = s([px, py], b, c); const d3 = s([px, py], c, a);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  if (inTri(x, y, [66, 16], [12, 40], [34, 46])) return [255, 255, 255, 255];
  if (inTri(x, y, [66, 16], [34, 46], [40, 66])) return [222, 228, 240, 255];
  const t = y / 80;
  return [Math.round(58 + t * 189), Math.round(109 + t * 91), Math.round(181 - t * 26), 255];
}

const collector = process.env.COLLECTOR ?? (lanAddress() ? `http://${lanAddress()}:8787` : '');
const stamped = appVersion(process.env.APP_VERSION);
fs.rmSync('dist', { recursive: true, force: true });
fs.cpSync('static', 'dist', { recursive: true });
// Pages can cache app.js past a deploy. A revision in the URL invalidates that
// cache entry without breaking old HTML or changing the packaged TV entrypoint.
const pagesRevision = process.env.PAGES_REVISION;
if (pagesRevision) {
  const indexPath = 'dist/index.html';
  const html = fs.readFileSync(indexPath, 'utf8');
  fs.writeFileSync(indexPath, html.replace('src="app.js"', `src="app.js?v=${encodeURIComponent(pagesRevision)}"`));
}
const appinfo = JSON.parse(fs.readFileSync('dist/appinfo.json', 'utf8'));
if (stamped !== null) {
  appinfo.version = stamped;
  fs.writeFileSync('dist/appinfo.json', `${JSON.stringify(appinfo, null, 2)}\n`);
}
fs.writeFileSync('dist/icon.png', png(80, 80, icon));
fs.writeFileSync('dist/cursor_blank.png', png(32, 32, () => [0, 0, 0, 0]));
await esbuild.build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  target: ['chrome120'],
  minify: true,
  outfile: 'dist/app.js',
  define: { __COLLECTOR__: JSON.stringify(collector) },
});
console.log(`built dist/ v${appinfo.version} (telemetry ${collector || 'off'})`);
