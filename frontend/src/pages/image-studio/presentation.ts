import type { EditorDocument } from './types';
import { getGeometry } from './renderer-geometry';

export function applyCanvasTransform(
  doc: EditorDocument,
  canvas: HTMLCanvasElement,
  overlayCanvas: HTMLCanvasElement,
  canvasFrame: HTMLDivElement,
  viewport?: HTMLElement,
): void {
  const geometry = getGeometry(doc);
  const viewportWidth = viewport?.clientWidth || 1080;
  const viewportHeight = viewport?.clientHeight || 720;
  const availableWidth = Math.max(1, viewportWidth - 24);
  const availableHeight = Math.max(1, viewportHeight - 24);
  const fit = Math.min(
    1,
    availableWidth / geometry.width,
    availableHeight / geometry.height,
  );
  const cssWidth = Math.max(1, geometry.width * fit * doc.zoom);
  const cssHeight = Math.max(1, geometry.height * fit * doc.zoom);

  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;
  overlayCanvas.style.width = `${cssWidth}px`;
  overlayCanvas.style.height = `${cssHeight}px`;
  canvasFrame.style.width = `${cssWidth}px`;
  canvasFrame.style.height = `${cssHeight}px`;
  canvasFrame.style.transform = `translate(${doc.panX}px, ${doc.panY}px)`;
}

export function updateMaskOverlay(
  doc: EditorDocument,
  brushActive: boolean,
  canvas: HTMLCanvasElement,
  overlayCanvas: HTMLCanvasElement,
): void {
  if (!brushActive || !doc.hasMask || canvas.width < 1 || canvas.height < 1) {
    overlayCanvas.style.display = 'none';
    return;
  }

  overlayCanvas.width = canvas.width;
  overlayCanvas.height = canvas.height;
  const ctx = overlayCanvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  ctx.drawImage(doc.maskCanvas, 0, 0, overlayCanvas.width, overlayCanvas.height);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = 'rgba(255, 65, 65, 0.8)';
  ctx.fillRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  ctx.globalCompositeOperation = 'source-over';
  overlayCanvas.style.display = 'block';
}

export function drawPreview(
  bitmap: ImageBitmap,
  doc: EditorDocument,
  canvas: HTMLCanvasElement,
  canvasContext: CanvasRenderingContext2D,
  overlayCanvas: HTMLCanvasElement,
  canvasFrame: HTMLDivElement,
  viewport?: HTMLElement,
): void {
  if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    overlayCanvas.width = bitmap.width;
    overlayCanvas.height = bitmap.height;
  }

  canvasContext.clearRect(0, 0, canvas.width, canvas.height);
  canvasContext.drawImage(bitmap, 0, 0);
  applyCanvasTransform(doc, canvas, overlayCanvas, canvasFrame, viewport);
}
