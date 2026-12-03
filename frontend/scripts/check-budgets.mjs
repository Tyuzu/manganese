import { readdir, stat, readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const dist = new URL('../dist/', import.meta.url);
const MAX_INITIAL_JS_GZIP_KB = 600;
const MAX_LAZY_CHUNK_RAW_KB = 1200;
const MAX_TOTAL_ASSET_RAW_MB = 8;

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
const indexFile = new URL('index.html', dist);
const indexHtml = await readFile(indexFile, 'utf8');
const initialScriptNames = new Set(
  [...indexHtml.matchAll(/<script[^>]+src="([^"]+)"/gi)].map((match) => match[1].split('?')[0].split('/').pop())
);

let initialJsGzip = 0;
let lazyLargest = 0;
let totalAssetRaw = 0;
for (const file of files) {
  const content = await readFile(file);
  const size = (await stat(file)).size;
  totalAssetRaw += size;
}
for (const file of jsFiles) {
  const content = await readFile(file);
  const rawSize = (await stat(file)).size;
  const name = file.pathname.split('/').pop();
  if (initialScriptNames.has(name)) initialJsGzip += gzipSync(content).length;
  if (!initialScriptNames.has(name)) lazyLargest = Math.max(lazyLargest, rawSize);
}

const initialKb = initialJsGzip / 1024;
const lazyLargestKb = lazyLargest / 1024;
const totalAssetMb = totalAssetRaw / 1024 / 1024;
console.log(`Bundle budget: initial JS gzip ${initialKb.toFixed(1)} KiB; largest lazy JS ${lazyLargestKb.toFixed(1)} KiB; total assets ${totalAssetMb.toFixed(2)} MiB`);

if (initialKb > MAX_INITIAL_JS_GZIP_KB) {
  throw new Error(`Initial bundle budget exceeded: ${initialKb.toFixed(1)} KiB (budget ${MAX_INITIAL_JS_GZIP_KB} KiB)`);
}
if (lazyLargestKb > MAX_LAZY_CHUNK_RAW_KB) {
  throw new Error(`Lazy chunk budget exceeded: ${lazyLargestKb.toFixed(1)} KiB (budget ${MAX_LAZY_CHUNK_RAW_KB} KiB)`);
}
if (totalAssetMb > MAX_TOTAL_ASSET_RAW_MB) {
  throw new Error(`Asset budget exceeded: ${totalAssetMb.toFixed(2)} MiB (budget ${MAX_TOTAL_ASSET_RAW_MB} MiB)`);
}
