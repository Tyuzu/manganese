import { readdir, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';

const dist = new URL('../dist/', import.meta.url);
const MAX_INITIAL_JS_GZIP_KB = 600;
const MAX_ASSET_RAW_KB = 1200;

async function collect(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const url = new URL(entry.name + '/', directory);
    if (entry.isDirectory()) files.push(...await collect(url));
    else files.push(new URL(entry.name, directory));
  }
  return files;
}

const files = await collect(dist);
const jsFiles = files.filter((file) => file.pathname.endsWith('.js'));
let jsGzip = 0;
let largest = 0;
for (const file of jsFiles) {
  const content = await readFile(file);
  jsGzip += gzipSync(content).length;
  largest = Math.max(largest, (await stat(file)).size);
}
const jsGzipKb = jsGzip / 1024;
const largestKb = largest / 1024;
console.log(`Bundle budget: JS gzip ${jsGzipKb.toFixed(1)} KiB; largest JS ${largestKb.toFixed(1)} KiB`);
if (jsGzipKb > MAX_INITIAL_JS_GZIP_KB) {
  throw new Error(`Bundle budget exceeded: JS gzip ${jsGzipKb.toFixed(1)} KiB (budget ${MAX_INITIAL_JS_GZIP_KB} KiB)`);
}
if (largestKb > MAX_ASSET_RAW_KB) {
  throw new Error(`Chunk budget exceeded: largest JS ${largestKb.toFixed(1)} KiB (budget ${MAX_ASSET_RAW_KB} KiB)`);
}
