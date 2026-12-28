// Saves every Impling's picture to static/imps/<id>.png for profile pictures, so the site never
// loads art from outside. Each picture is 640 x 640 drawn in 10-pixel blocks; it is saved at
// 64 x 64 (one pixel per block), which keeps the art exactly the same and the files tiny.
// It stops if any block isn't one solid colour, so the art is never changed.
// Run: npm run imp-pictures   (only needed again if the artwork ever changes; it carries on where it stopped)
// Or, from a folder of the original 640 x 640 pictures named 1.png ... 2222.png (or 1 ... 2222):
//      npm run imp-pictures -- /path/to/folder
import { mkdir, writeFile, access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { inflateSync, deflateSync, crc32 } from 'node:zlib';

const SUPPLY = 2222, FIRST_ID = 1, BLOCK = 10, SIZE = 64;
const GATEWAY = 'https://gateway.pinata.cloud/ipfs/';
const OUT = new URL('../static/imps/', import.meta.url);

const LOCAL = process.argv[2];
const meta = id => fetch(`https://www.impz.club/api/metadata/${id}`).then(r => { if (!r.ok) throw new Error(`metadata #${id}: HTTP ${r.status}`); return r.json(); });
const folder = LOCAL ? 'local' : (await meta(FIRST_ID)).image.match(/^ipfs:\/\/(\w+)\/\d+$/)?.[1];
if (!folder) throw new Error('unexpected image address in the metadata');
if (!LOCAL) for (const id of [2, 777, 1500, SUPPLY]) { // spot-check that every picture sits in the same folder
  if ((await meta(id)).image !== `ipfs://${folder}/${id}`) throw new Error(`#${id} picture is somewhere else`);
}

function decode(png) {
  let i = 8, width, height, type, depth, palette, idat = [];
  while (i < png.length) {
    const len = png.readUInt32BE(i), kind = png.toString('latin1', i + 4, i + 8), data = png.subarray(i + 8, i + 8 + len);
    if (kind === 'IHDR') [width, height, depth, type] = [data.readUInt32BE(0), data.readUInt32BE(4), data[8], data[9]];
    if (kind === 'PLTE') palette = data;
    if (kind === 'IDAT') idat.push(data);
    i += 12 + len;
  }
  if (depth !== 8 || ![2, 3, 6].includes(type) || data_interlaced(png)) throw new Error(`unsupported PNG (type ${type}, depth ${depth})`);
  const bpp = { 2: 3, 3: 1, 6: 4 }[type], stride = width * bpp, raw = inflateSync(Buffer.concat(idat));
  const rgb = Buffer.alloc(width * height * 3);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? line[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      line[x] = (line[x] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter]) & 255;
    }
    for (let x = 0; x < width; x++) {
      const src = type === 3 ? palette.subarray(line[x] * 3, line[x] * 3 + 3) : line.subarray(x * bpp, x * bpp + 3);
      if (type === 6 && line[x * 4 + 3] !== 255) throw new Error('see-through pixels are not expected');
      src.copy(rgb, (y * width + x) * 3);
    }
    prev = line;
  }
  return { width, height, rgb };
}
function data_interlaced(png) { return png[28] !== 0; } // IHDR interlace byte

function shrink({ width, height, rgb }, id) {
  if (width !== SIZE * BLOCK || height !== SIZE * BLOCK) throw new Error(`#${id} is ${width} x ${height}`);
  const out = Buffer.alloc(SIZE * SIZE * 3);
  for (let by = 0; by < SIZE; by++) for (let bx = 0; bx < SIZE; bx++) {
    const first = ((by * BLOCK) * width + bx * BLOCK) * 3;
    for (let y = 0; y < BLOCK; y++) for (let x = 0; x < BLOCK; x++) {
      const at = ((by * BLOCK + y) * width + bx * BLOCK + x) * 3;
      if (rgb[at] !== rgb[first] || rgb[at + 1] !== rgb[first + 1] || rgb[at + 2] !== rgb[first + 2]) throw new Error(`#${id}: block ${bx},${by} is not one colour`);
    }
    rgb.copy(out, (by * SIZE + bx) * 3, first, first + 3);
  }
  return out;
}

function encode(rgb) {
  const chunk = (kind, data) => {
    const body = Buffer.concat([Buffer.from(kind, 'latin1'), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4);
    len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  // Pixel art has few colours: store a colour list and one byte a pixel when it fits (same picture, smaller file).
  const colours = new Map();
  for (let i = 0; i < rgb.length; i += 3) { const key = rgb.readUIntBE(i, 3); if (!colours.has(key)) colours.set(key, colours.size); }
  const indexed = colours.size <= 256, bpp = indexed ? 1 : 3;
  const pixels = indexed ? Buffer.from(Array.from({ length: SIZE * SIZE }, (_, i) => colours.get(rgb.readUIntBE(i * 3, 3)))) : rgb;
  const head = Buffer.alloc(13);
  head.writeUInt32BE(SIZE, 0); head.writeUInt32BE(SIZE, 4); head[8] = 8; head[9] = indexed ? 3 : 2;
  const rows = Buffer.concat(Array.from({ length: SIZE }, (_, y) => Buffer.concat([Buffer.from([0]), pixels.subarray(y * SIZE * bpp, (y + 1) * SIZE * bpp)])));
  const palette = indexed ? [chunk('PLTE', Buffer.concat([...colours.keys()].map(k => { const b = Buffer.alloc(3); b.writeUIntBE(k, 0, 3); return b; })))] : [];
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), ...palette, chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function download(id) {
  if (LOCAL) return readFile(join(LOCAL, `${id}.png`)).catch(() => readFile(join(LOCAL, String(id))));
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${GATEWAY}${folder}/${id}`).catch(e => ({ ok: false, status: e.message }));
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    if (attempt === 12) throw new Error(`#${id}: HTTP ${res.status} (run it again later: it carries on where it stopped)`);
    await sleep(Math.min(60000, 5000 * attempt)); // the free gateway limits how fast we ask
  }
}

await mkdir(OUT, { recursive: true });
let next = FIRST_ID, done = 0;
const worker = async () => {
  while (next < FIRST_ID + SUPPLY) {
    const id = next++, file = new URL(`${id}.png`, OUT);
    if (await access(file).then(() => true, () => false)) { done++; continue; } // already saved by an earlier run
    const small = shrink(decode(await download(id)), id), png = encode(small);
    if (!decode(png).rgb.equals(small)) throw new Error(`#${id}: saved picture differs`); // never save a changed picture
    await writeFile(file, png);
    if (++done % 100 === 0) console.log(`${done} of ${SUPPLY}`);
    if (!LOCAL) await sleep(700);
  }
};
await worker(); // one at a time: the free gateway refuses quicker downloads
console.log(`Saved ${SUPPLY} pictures to static/imps/`);
