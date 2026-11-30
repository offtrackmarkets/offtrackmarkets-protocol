// Build: src/ -> dist/ (deploy output). Processes brand assets, traces the favicon, copies the logo explicitly.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.find((a) => a.startsWith('--out='));
const out = path.resolve(root, outArg ? outArg.slice(6) : 'dist');
if (!out.startsWith(root + path.sep)) throw new Error('refusing to write outside the project folder');

const LOGO_ALPHA = path.join(root, 'brand', 'LOGO OFFTRACK PNG...png'); // RGBA, colourtype 6, black-transparent regions
const BG_HEX = readToken('--void');
const rm = (p) => fs.rmSync(p, { recursive: true, force: true });

function readToken(name) {
  const css = fs.readFileSync(path.join(root, 'src/css/tokens.css'), 'utf8');
  const m = css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error('token missing: ' + name);
  return m[1];
}
const hexToRgb = (h) => ({ r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) });

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const s = path.join(from, e.name), d = path.join(to, e.name);
    e.isDirectory() ? copyDir(s, d) : fs.copyFileSync(s, d);
  }
}

// Glyph bounding box (alpha > 200) from the real pixel grid.
async function glyphBox() {
  const { data, info } = await sharp(LOGO_ALPHA).raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, y0 = info.height, x1 = 0, y1 = 0;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    if (data[(y * info.width + x) * 4 + 3] > 200) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  const side = Math.ceil(Math.max(x1 - x0, y1 - y0) * 1.06);
  const cx = Math.round((x0 + x1) / 2), cy = Math.round((y0 + y1) / 2);
  const left = Math.max(0, Math.min(info.width - side, cx - (side >> 1)));
  const top = Math.max(0, Math.min(info.height - side, cy - (side >> 1)));
  return { left, top, width: side, height: side };
}

// sharp/libvips premultiplies RGBA before resampling, so black-transparent regions cannot bleed into edges.
const square = async (size, box) =>
  sharp(LOGO_ALPHA).extract(box).resize(size, size, { kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toBuffer();

async function fringeReport(buf) {
  const { data } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  let blackEdge = 0, edge = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a > 8 && a < 250) { edge++; if (data[i] + data[i + 1] + data[i + 2] < 30) blackEdge++; }
  }
  return { edge, blackEdge };
}

// Trace the 32x32 pixel grid into SVG rects (channels snapped to 8-steps, runs merged per row).
async function traceFavicon(box) {
  const { data } = await sharp(await square(32, box)).raw().toBuffer({ resolveWithObject: true });
  const q = (v) => Math.min(255, Math.round(v / 8) * 8);
  const hx = (v) => v.toString(16).padStart(2, '0');
  const cell = (x, y) => {
    const i = (y * 32 + x) * 4;
    const a = Math.round((data[i + 3] / 255) * 8) / 8;
    return a === 0 ? null : { fill: '#' + hx(q(data[i])) + hx(q(data[i + 1])) + hx(q(data[i + 2])), a };
  };
  let rects = '';
  for (let y = 0; y < 32; y++) {
    let x = 0;
    while (x < 32) {
      const c = cell(x, y);
      if (!c) { x++; continue; }
      let w = 1;
      while (x + w < 32) { const n = cell(x + w, y); if (!n || n.fill !== c.fill || n.a !== c.a) break; w++; }
      rects += `<rect x="${x}" y="${y}" width="${w}" height="1" fill="${c.fill}"${c.a < 1 ? ` fill-opacity="${c.a}"` : ''}/>`;
      x += w;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" shape-rendering="crispEdges">${rects}</svg>\n`;
}

const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

async function main() {
  rm(out);
  copyDir(path.join(root, 'src'), out);

  // proof builds: stamp a CA into the copied register only (never src/)
  if (process.env.OFFTRACK_CA) {
    const f = path.join(out, 'js/register.js');
    const s = fs.readFileSync(f, 'utf8');
    if (!s.includes("const CA_VALUE = '';")) throw new Error('CA_VALUE anchor missing');
    fs.writeFileSync(f, s.replace("const CA_VALUE = '';", `const CA_VALUE = ${JSON.stringify(process.env.OFFTRACK_CA)};`));
  }

  const box = await glyphBox();
  const brand = path.join(out, 'brand');
  fs.mkdirSync(brand, { recursive: true });

  // LOGO: explicitly written into dist/brand/ (hero 768px, nav 96px), premultiplied resize.
  const logo = await square(768, box);
  const logoSm = await square(96, box);
  fs.writeFileSync(path.join(brand, 'logo.png'), logo);
  fs.writeFileSync(path.join(brand, 'logo-sm.png'), logoSm);
  const fr = await fringeReport(logo);

  const bg = hexToRgb(BG_HEX);
  const touch = await sharp({ create: { width: 180, height: 180, channels: 4, background: { ...bg, alpha: 1 } } })
    .composite([{ input: await square(140, box), gravity: 'centre' }]).png().toBuffer();
  fs.writeFileSync(path.join(brand, 'apple-touch-icon.png'), touch);
  const og = await sharp({ create: { width: 1200, height: 630, channels: 4, background: { ...bg, alpha: 1 } } })
    .composite([{ input: await square(440, box), gravity: 'centre' }]).png().toBuffer();
  fs.writeFileSync(path.join(brand, 'og.png'), og);

  fs.writeFileSync(path.join(out, 'favicon.svg'), await traceFavicon(box));

  // theme-color injected from tokens (keeps hex literals out of src/index.html)
  const idx = path.join(out, 'index.html');
  fs.writeFileSync(idx, fs.readFileSync(idx, 'utf8').replace('%%THEME%%', BG_HEX));

  console.log(`build ok -> ${path.relative(root, out)}/`);
  console.log(`glyph crop ${box.left},${box.top} ${box.width}px | logo edge px ${fr.edge}, near-black edge px ${fr.blackEdge}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
