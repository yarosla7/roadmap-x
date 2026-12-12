import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const output=new URL('./generated/',import.meta.url);
const root=new URL('../',import.meta.url);
await mkdir(output,{recursive:true});
execFileSync(process.execPath,[new URL('scripts/bundle-web.mjs',root),new URL('index.html',output),'windows'].map(value=>value instanceof URL?fileURLToPath(value):value));

// Reuse the artwork in the macOS app and wrap its PNG images in an ICO directory.
const icon = await readFile(new URL('design/icons/01-rhythm/RMX.icns', root));
if (icon.toString('ascii', 0, 4) !== 'icns') throw new Error('Invalid RM X icon');
const iconSizes = new Map([['ic11', 32], ['ic12', 64], ['ic07', 128], ['ic08', 256]]);
const images = [];
for (let offset = 8; offset < icon.length;) {
  const type = icon.toString('ascii', offset, offset + 4);
  const size = icon.readUInt32BE(offset + 4);
  if (size < 8 || offset + size > icon.length) throw new Error('Invalid icon image length');
  if (iconSizes.has(type)) images.push([iconSizes.get(type), icon.subarray(offset + 8, offset + size)]);
  offset += size;
}
if (images.length !== iconSizes.size) throw new Error('Missing Windows icon size');
images.sort(([a], [b]) => a - b);
const header = Buffer.alloc(6 + images.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(images.length, 4);
let offset = header.length;
for (const [index, [size, bytes]] of images.entries()) {
  const entry = 6 + index * 16;
  header[entry] = header[entry + 1] = size % 256;
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(bytes.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += bytes.length;
}
await writeFile(new URL('RMX.ico', output), Buffer.concat([header, ...images.map(([, bytes]) => bytes)]));
