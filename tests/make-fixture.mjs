// Generates a synthetic fridge-interior image for the end-to-end test.
// It is deliberately crude: it exercises the upload/downscale/analyse pipeline,
// NOT the quality of ingredient recognition. Recognition quality can only be
// judged on a real photograph of a real fridge.
import zlib from "node:zlib";
import fs from "node:fs";
import path from "node:path";

const W = 900;
const H = 1200;

const px = Buffer.alloc(W * H * 3);

function set(x, y, r, g, b) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const o = (y * W + x) * 3;
  px[o] = r;
  px[o + 1] = g;
  px[o + 2] = b;
}

function rect(x0, y0, w, h, r, g, b) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) set(x, y, r, g, b);
}

// Fridge interior: bright, cool white walls.
rect(0, 0, W, H, 232, 236, 234);

// Shelves as glass bars.
for (const y of [300, 620, 940]) rect(0, y, W, 10, 176, 188, 192);

// Items on the shelves, roughly food-coloured.
const items = [
  [60, 150, 120, 145, 245, 240, 230], // milk carton
  [220, 190, 90, 105, 224, 196, 120], // butter block
  [350, 170, 130, 125, 196, 60, 52], // tomatoes box
  [520, 160, 150, 135, 92, 140, 64], // greens
  [710, 180, 130, 115, 236, 214, 92], // cheese
  [70, 470, 150, 140, 210, 170, 96], // eggs carton
  [260, 490, 140, 120, 168, 92, 84], // meat pack
  [440, 460, 180, 150, 120, 156, 88], // broccoli
  [660, 480, 170, 140, 236, 236, 224], // yoghurt tubs
  [80, 790, 160, 140, 158, 108, 68], // jar
  [280, 800, 130, 130, 224, 132, 60], // carrots
  [450, 780, 200, 150, 88, 116, 152], // fish pack
  [690, 800, 150, 140, 200, 200, 190], // tofu
];
for (const [x, y, w, h, r, g, b] of items) rect(x, y, w, h, r, g, b);

// PNG encoding.
function crc32(buf) {
  const t = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  let c = 0xffffffff;
  for (const b of buf) c = t[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

const raw = Buffer.alloc((W * 3 + 1) * H);
let o = 0;
for (let y = 0; y < H; y++) {
  raw[o++] = 0;
  px.copy(raw, o, y * W * 3, (y + 1) * W * 3);
  o += W * 3;
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8;
ihdr[9] = 2;

const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", zlib.deflateSync(raw)),
  chunk("IEND", Buffer.alloc(0)),
]);

const out = path.join(import.meta.dirname, "fixtures", "fridge.png");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, png);
console.log("wrote", out, png.length, "bytes");
