import type { RenderResult } from './types';

const WORKER_SOURCE = String.raw`
const sources = new Map();
const baseCache = new Map();
const cancelledJobs = new Set();

const CACHE_LIMIT = 4;
const TILE_ROWS = 128;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function tick() {
  return new Promise(resolve => setTimeout(resolve, 0));
}

function getCrop(message, source) {
  const crop = message.crop || { x: 0, y: 0, width: source.width, height: source.height };
  const x = clamp(Math.round(crop.x), 0, source.width - 1);
  const y = clamp(Math.round(crop.y), 0, source.height - 1);
  const width = clamp(Math.round(crop.width), 1, source.width - x);
  const height = clamp(Math.round(crop.height), 1, source.height - y);
  return { x, y, width, height };
}

function getBaseCanvas(message, source, width, height) {
  const crop = getCrop(message, source);
  const rotation = ((message.rotation || 0) % 360 + 360) % 360;
  const filters = message.filters || {};
  const cacheKey = JSON.stringify([message.docId, crop, rotation, !!message.flipX, !!message.flipY, width, height, filters.blur || 0]);
  const cached = baseCache.get(cacheKey);
  if (cached) {
    baseCache.delete(cacheKey);
    baseCache.set(cacheKey, cached);
    return cached;
  }

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { alpha: true, willReadFrequently: true });
  if (!ctx) throw new Error("Could not create the OffscreenCanvas 2D context.");

  const swapped = rotation === 90 || rotation === 270;
  const rotatedWidth = swapped ? crop.height : crop.width;
  const rotatedHeight = swapped ? crop.width : crop.height;
  const scale = Math.min(width / rotatedWidth, height / rotatedHeight);

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(rotation * Math.PI / 180);
  ctx.scale(scale * (message.flipX ? -1 : 1), scale * (message.flipY ? -1 : 1));

  const blur = Math.max(0, Number(filters.blur || 0));
  if (blur > 0) ctx.filter = "blur(" + (blur * scale) + "px)";

  ctx.drawImage(source, crop.x, crop.y, crop.width, crop.height, -crop.width / 2, -crop.height / 2, crop.width, crop.height);
  ctx.restore();

  baseCache.set(cacheKey, canvas);
  while (baseCache.size > CACHE_LIMIT) {
    const firstKey = baseCache.keys().next().value;
    baseCache.delete(firstKey);
  }
  return canvas;
}

async function processPixels(canvas, ctx, message, maskCanvas, useGpu) {
  const width = canvas.width;
  const height = canvas.height;
  const filters = message.filters || {};
  const selective = !!message.maskEnabled && !!maskCanvas;

  const brightness = (filters.brightness || 0) / 100 * 255;
  const contrast = 1 + (filters.contrast || 0) / 100;
  const saturation = 1 + (filters.saturation || 0) / 100;
  const exposure = Math.pow(2, (filters.exposure || 0) / 100);
  const temperature = (filters.temperature || 0) * 0.6;
  const vignette = (filters.vignette || 0) / 100;

  const tone = message.tone || {};
  const shadows = Number(tone.shadows || 0) / 100;
  const highlights = Number(tone.highlights || 0) / 100;
  const blacks = Number(tone.blacks || 0) / 100;
  const whites = Number(tone.whites || 0) / 100;
  const red = Number(tone.red || 0) / 100;
  const green = Number(tone.green || 0) / 100;
  const blue = Number(tone.blue || 0) / 100;

  for (let top = 0; top < height; top += TILE_ROWS) {
    if (cancelledJobs.has(message.id)) return;

    const tileHeight = Math.min(TILE_ROWS, height - top);
    const image = ctx.getImageData(0, top, width, tileHeight);
    let maskData = null;

    if (selective && maskCanvas) {
      maskData = maskCanvas.getContext("2d", { willReadFrequently: true }).getImageData(0, top, width, tileHeight).data;
    }

    const data = image.data;

    for (let y = 0; y < tileHeight; y++) {
      const fullY = top + y;
      const normalizedY = (fullY - height / 2) / Math.max(1, height / 2);

      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const originalR = data[i];
        const originalG = data[i + 1];
        const originalB = data[i + 2];
        const amount = selective && maskData ? maskData[i + 3] / 255 : 1;
        if (amount <= 0) continue;

        const luminance = originalR * 0.2126 + originalG * 0.7152 + originalB * 0.0722;
        let r = luminance + (originalR - luminance) * saturation;
        let g = luminance + (originalG - luminance) * saturation;
        let b = luminance + (originalB - luminance) * saturation;

        r = (r - 127.5) * contrast + 127.5;
        g = (g - 127.5) * contrast + 127.5;
        b = (b - 127.5) * contrast + 127.5;

        r = r * exposure + brightness + temperature;
        g = g * exposure + brightness;
        b = b * exposure + brightness - temperature;

        if (vignette > 0) {
          const nx = (x - width / 2) / Math.max(1, width / 2);
          const distance = Math.sqrt(nx * nx + normalizedY * normalizedY);
          const edge = clamp((distance - 0.25) / 0.75, 0, 1);
          const factor = 1 - vignette * edge * 0.85;
          r *= factor;
          g *= factor;
          b *= factor;
        }

        if (shadows !== 0 || highlights !== 0 || blacks !== 0 || whites !== 0) {
          const lum = clamp((r + g + b) / 765, 0, 1);
          r += shadows * (1 - lum) * 255;
          g += shadows * (1 - lum) * 255;
          b += shadows * (1 - lum) * 255;
          r += highlights * lum * 255;
          g += highlights * lum * 255;
          b += highlights * lum * 255;
          r -= blacks * 255 * (1 - lum);
          g -= blacks * 255 * (1 - lum);
          b -= blacks * 255 * (1 - lum);
          r += whites * 255 * lum;
          g += whites * 255 * lum;
          b += whites * 255 * lum;
        }

        r += red * 255;
        g += green * 255;
        b += blue * 255;

        data[i] = clamp(originalR + (r - originalR) * amount, 0, 255);
        data[i + 1] = clamp(originalG + (g - originalG) * amount, 0, 255);
        data[i + 2] = clamp(originalB + (b - originalB) * amount, 0, 255);
      }
    }

    ctx.putImageData(image, 0, top);
    self.postMessage({ id: message.id, progress: Math.min(1, (top + tileHeight) / height) });
    await tick();
  }
}

async function runRender(message) {
  const source = sources.get(message.docId);
  if (!source) {
    self.postMessage({ id: message.id, error: "The source image is no longer available in the worker." });
    return;
  }

  let maskBitmap = message.maskBitmap || null;
  try {
    if (cancelledJobs.has(message.id)) {
      self.postMessage({ id: message.id, cancelled: true });
      return;
    }

    const width = Math.max(1, Math.round(message.width));
    const height = Math.max(1, Math.round(message.height));
    const base = getBaseCanvas(message, source, width, height);
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d", { alpha: true, willReadFrequently: true });
    if (!ctx) throw new Error("Could not create output canvas context.");

    if (message.mime === "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(base, 0, 0);

    let maskCanvas = null;
    if (maskBitmap) {
      maskCanvas = new OffscreenCanvas(width, height);
      const maskCtx = maskCanvas.getContext("2d", { alpha: true, willReadFrequently: true });
      if (maskCtx) maskCtx.drawImage(maskBitmap, 0, 0, width, height);
    }

    if (maskBitmap && typeof maskBitmap.close === "function") {
      maskBitmap.close();
      maskBitmap = null;
    }

    if (message.comparison !== "hold") {
      await processPixels(canvas, ctx, message, maskCanvas, false);
      if (message.comparison === "split") {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width / 2, height);
        ctx.clip();
        ctx.drawImage(base, 0, 0);
        ctx.restore();
      }
    }

    if (cancelledJobs.has(message.id)) {
      self.postMessage({ id: message.id, cancelled: true });
      return;
    }

    const text = String(message.text || "").trim();
    if (text) {
      ctx.save();
      const font = String(message.textFont || "Inter").replace(/["']/g, "");
      const fontSize = Math.max(16, Math.round(width * 0.035));
      ctx.font = "bold " + fontSize + "px \"" + font + "\", sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      const opacity = clamp(Number(message.textOpacity ?? 100) / 100, 0, 1);
      const textHex = String(message.textColor || "#ffffff").replace('#','');
      const textValue = parseInt(textHex.length === 3 ? textHex.split('').map(char => char + char).join('') : textHex, 16);
      ctx.fillStyle = Number.isFinite(textValue)
        ? 'rgba(' + ((textValue >> 16) & 255) + ',' + ((textValue >> 8) & 255) + ',' + (textValue & 255) + ',' + opacity + ')'
        : 'rgba(255,255,255,' + opacity + ')';
      ctx.shadowColor = "rgba(0,0,0," + clamp(Number(message.textShadow || 0) / 40 * 0.8, 0, 0.8) + ")";
      ctx.shadowBlur = Number(message.textShadow || 0) * width / 1000;
      const x = width / 2;
      const y = height - Math.max(18, height * 0.035);
      const stroke = Number(message.textStroke || 0);
      if (stroke > 0) {
        ctx.lineWidth = stroke * width / 1000;
        ctx.strokeStyle = "rgba(0,0,0," + opacity + ")";
        ctx.strokeText(text, x, y);
      }
      ctx.fillText(text, x, y);
      ctx.restore();
    }

    if (cancelledJobs.has(message.id)) {
      self.postMessage({ id: message.id, cancelled: true });
      return;
    }

    if (message.mime) {
      const blob = await canvas.convertToBlob({ type: message.mime, quality: message.quality });
      if (cancelledJobs.has(message.id)) {
        self.postMessage({ id: message.id, cancelled: true });
        return;
      }
      self.postMessage({ id: message.id, blob, width, height });
    } else {
      const bitmap = await createImageBitmap(canvas);
      if (cancelledJobs.has(message.id)) {
        bitmap.close();
        self.postMessage({ id: message.id, cancelled: true });
        return;
      }
      self.postMessage({ id: message.id, bitmap, width, height }, [bitmap]);
    }
  } catch (error) {
    self.postMessage({ id: message.id, error: error && error.message ? error.message : String(error) });
  } finally {
    if (maskBitmap && typeof maskBitmap.close === "function") maskBitmap.close();
    cancelledJobs.delete(message.id);
  }
}

self.onmessage = event => {
  const message = event.data || {};
  if (message.type === "load") {
    const previous = sources.get(message.docId);
    if (previous && typeof previous.close === "function") previous.close();
    sources.set(message.docId, message.bitmap);
    return;
  }
  if (message.type === "unload") {
    const previous = sources.get(message.docId);
    if (previous && typeof previous.close === "function") previous.close();
    sources.delete(message.docId);
    for (const key of baseCache.keys()) {
      if (String(key).includes(message.docId)) baseCache.delete(key);
    }
    return;
  }
  if (message.type === "cancel") {
    cancelledJobs.add(message.id);
    return;
  }
  if (message.type === "render") runRender(message);
};
`;

export class WorkerRenderer {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, { resolve: (value: RenderResult) => void; reject: (error: Error) => void; onProgress?: (value: number) => void }>();

  constructor() {
    if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") return;
    try {
      const blob = new Blob([WORKER_SOURCE], { type: "text/javascript" });
      const url = URL.createObjectURL(blob);
      this.worker = new Worker(url);
      URL.revokeObjectURL(url);

      this.worker.onmessage = (event: MessageEvent) => {
        const message = event.data || {};
        const pending = this.pending.get(message.id);
        if (!pending) {
          if (message.bitmap) message.bitmap.close();
          return;
        }
        if (typeof message.progress === "number") {
          pending.onProgress?.(message.progress);
          return;
        }
        this.pending.delete(message.id);
        if (message.cancelled) {
          pending.reject(new DOMException("Render cancelled.", "AbortError"));
          return;
        }
        if (message.error) {
          pending.reject(new Error(message.error));
          return;
        }
        pending.resolve({ bitmap: message.bitmap, blob: message.blob, width: message.width, height: message.height });
      };

      this.worker.onerror = (event) => {
        const error = new Error(event.message || "Image renderer worker failed.");
        for (const item of this.pending.values()) item.reject(error);
        this.pending.clear();
      };
    } catch {
      this.worker = null;
    }
  }

  get available(): boolean { return !!this.worker; }

  load(docId: string, bitmap: ImageBitmap): void {
    if (!this.worker) {
      bitmap.close();
      return;
    }
    this.worker.postMessage({ type: "load", docId, bitmap }, [bitmap]);
  }

  unload(docId: string): void {
    this.worker?.postMessage({ type: "unload", docId });
  }

  render(payload: Record<string, unknown>, maskBitmap: ImageBitmap | null, onProgress?: (progress: number) => void): { id: number; promise: Promise<RenderResult> } {
    if (!this.worker) throw new Error("Worker renderer is not available.");
    const id = this.nextId++;
    const promise = new Promise<RenderResult>((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onProgress });
    });
    const message = { ...payload, type: "render", id, maskBitmap };
    if (maskBitmap) this.worker.postMessage(message, [maskBitmap]);
    else this.worker.postMessage(message);
    return { id, promise };
  }

  cancel(id: number): void { this.worker?.postMessage({ type: "cancel", id }); }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const item of this.pending.values()) item.reject(new Error("Renderer disposed."));
    this.pending.clear();
  }
}

export class BitmapCache {
  private values = new Map<string, ImageBitmap>();
  constructor(private limit = 8) {}

  get(key: string): ImageBitmap | undefined {
    const bitmap = this.values.get(key);
    if (!bitmap) return undefined;
    this.values.delete(key);
    this.values.set(key, bitmap);
    return bitmap;
  }

  set(key: string, bitmap: ImageBitmap): void {
    const previous = this.values.get(key);
    if (previous && previous !== bitmap) previous.close();
    this.values.delete(key);
    this.values.set(key, bitmap);
    while (this.values.size > this.limit) {
      const firstKey = this.values.keys().next().value;
      if (!firstKey) break;
      this.values.get(firstKey)?.close();
      this.values.delete(firstKey);
    }
  }

  clear(): void {
    for (const bitmap of this.values.values()) bitmap.close();
    this.values.clear();
  }
}
