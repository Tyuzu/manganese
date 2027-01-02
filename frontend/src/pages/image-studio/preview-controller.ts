import type { EditorDocument, RenderResult } from './types';
import { BitmapCache } from './bitmap-cache';
import { WorkerRenderer } from './worker-renderer';
import { getGeometry } from './renderer-geometry';
import { renderFallback } from './fallback-renderer';
import { getPreviewDimensions, previewCacheKey } from './document';
import { mergeAdjustmentFilters } from './adjustments';
import { drawPreview } from './presentation';

export interface PreviewControllerContext {
  activeDocument: () => EditorDocument | null;
  renderer: () => WorkerRenderer;
  bitmapCache: BitmapCache;
  canvas: HTMLCanvasElement;
  canvasContext: CanvasRenderingContext2D;
  overlayCanvas: HTMLCanvasElement;
  canvasFrame: HTMLDivElement;
  canvasScroll: HTMLElement;
  setStatus: (message: string) => void;
  setLoading: (loading: boolean) => void;
}

export function createPreviewController(context: PreviewControllerContext) {
  const { activeDocument, renderer: getRenderer, bitmapCache, canvas, canvasContext, overlayCanvas, canvasFrame, canvasScroll, setStatus, setLoading } = context;
  let activeJob = 0;
  let renderVersion = 0;
  let renderTimer = 0;
  let animationFrame = 0;

  function cancelCurrent(): void {
    if (!activeJob) return;
    getRenderer().cancel(activeJob);
    activeJob = 0;
  }

  function invalidate(): void {
    renderVersion++;
    cancelCurrent();
  }

  async function render(): Promise<void> {
    const doc = activeDocument();
    if (!doc) return;
    const currentVersion = ++renderVersion;
    cancelCurrent();
    const renderer = getRenderer();
    const { width, height } = getPreviewDimensions(doc);
    const key = previewCacheKey(doc, width, height);
    const cached = bitmapCache.get(key);
    if (cached) {
      drawPreview(cached, doc, canvas, canvasContext, overlayCanvas, canvasFrame, canvasScroll);
      return;
    }

    setStatus('Rendering preview…');
    setLoading(true);
    let maskBitmap: ImageBitmap | null = null;
    try {
      if (doc.hasMask && doc.maskEnabled) maskBitmap = await createImageBitmap(doc.maskCanvas);
      if (currentVersion !== renderVersion) { maskBitmap?.close(); return; }

      let result: RenderResult;
      if (renderer.available) {
        const renderJob = renderer.render({
          docId: doc.id,
          width,
          height,
          crop: getGeometry(doc).crop,
          rotation: doc.rotation,
          flipX: doc.flipX,
          flipY: doc.flipY,
          filters: mergeAdjustmentFilters(doc),
          maskEnabled: doc.maskEnabled,
          isExport: false,
          text: doc.text,
          tone: doc.tone,
          textFont: doc.textFont,
          textColor: doc.textColor,
          textOpacity: doc.textOpacity,
          textStroke: doc.textStroke,
          textShadow: doc.textShadow,
          comparison: doc.comparison,
        }, maskBitmap);
        maskBitmap = null;
        activeJob = renderJob.id;
        try {
          result = await Promise.race([
            renderJob.promise,
            new Promise<never>((_, reject) => { window.setTimeout(() => reject(new Error('Preview worker timed out.')), 5000); }),
          ]);
        } catch {
          result = await renderFallback(doc, width, height, null, null, 0.92);
        }
        if (activeJob === renderJob.id) activeJob = 0;
      } else {
        result = await renderFallback(doc, width, height, maskBitmap, null, 0.92);
        maskBitmap?.close();
        maskBitmap = null;
      }

      if (!result.bitmap || result.width <= 0 || result.height <= 0) {
        result = await renderFallback(doc, width, height, null, null, 0.92);
      }
      const bitmap = result.bitmap;
      if (!bitmap) throw new Error('Preview renderer returned no bitmap.');
      if (currentVersion !== renderVersion) { bitmap.close(); return; }
      bitmapCache.set(key, bitmap);
      drawPreview(bitmap, doc, canvas, canvasContext, overlayCanvas, canvasFrame, canvasScroll);
      setStatus('Preview updated');
    } catch (error) {
      maskBitmap?.close();
      if (error instanceof DOMException && error.name === 'AbortError') return;
      const message = error instanceof Error ? error.message : 'Rendering failed';
      if (message.includes('The source image is no longer available in the worker.')) {
        setStatus('Preparing preview…');
        window.setTimeout(() => schedule(100), 150);
        return;
      }
      setStatus(message);
    } finally {
      setLoading(false);
    }
  }

  function schedule(delay = 55): void {
    window.clearTimeout(renderTimer);
    renderTimer = window.setTimeout(() => {
      if (animationFrame) cancelAnimationFrame(animationFrame);
      animationFrame = requestAnimationFrame(() => { void render(); });
    }, delay);
  }

  function clearScheduled(): void {
    window.clearTimeout(renderTimer);
    renderTimer = 0;
    if (animationFrame) { cancelAnimationFrame(animationFrame); animationFrame = 0; }
  }

  function dispose(): void {
    clearScheduled();
    invalidate();
  }

  return { render, schedule, cancelCurrent, invalidate, clearScheduled, dispose };
}
