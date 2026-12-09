import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const source = path.join(root, "assets", "icon.svg");
const iconsDir = path.join(root, "src-tauri", "icons");
await fs.mkdir(iconsDir, { recursive: true });

const sizes = [16, 24, 32, 48, 64, 128, 256];
const images = await Promise.all(
  sizes.map((size) => sharp(source, { density: 384 }).resize(size, size).png().toBuffer()),
);

for (const [name, size] of [
  ["32x32.png", 32],
  ["128x128.png", 128],
  ["128x128@2x.png", 256],
  ["icon.png", 512],
]) {
  await sharp(source, { density: 512 }).resize(size, size).png().toFile(path.join(iconsDir, name));
}

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(images.length, 4);

const entries = [];
let offset = 6 + images.length * 16;
for (let index = 0; index < images.length; index += 1) {
  const image = images[index];
  const size = sizes[index];
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size === 256 ? 0 : size, 0);
  entry.writeUInt8(size === 256 ? 0 : size, 1);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(image.length, 8);
  entry.writeUInt32LE(offset, 12);
  entries.push(entry);
  offset += image.length;
}

await fs.writeFile(
  path.join(iconsDir, "icon.ico"),
  Buffer.concat([header, ...entries, ...images]),
);

console.log("Generated Tauri icons.");
