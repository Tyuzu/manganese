import type { EditorDocument, MaskLayer } from './types';

export function activeMaskLayer(doc: EditorDocument): MaskLayer | null {
  return doc.maskLayers.find((layer) => layer.id === doc.activeMaskId)
    || doc.maskLayers[0]
    || null;
}

export function snapshotMaskLayer(doc: EditorDocument, layer: MaskLayer): void {
  const snapshot = document.createElement('canvas');
  snapshot.width = layer.canvas.width;
  snapshot.height = layer.canvas.height;
  snapshot.getContext('2d')?.drawImage(layer.canvas, 0, 0);
  layer.history.push(snapshot);
  if (layer.history.length > 20) layer.history.shift();
}

export function rebuildMaskComposite(doc: EditorDocument): void {
  const ctx = doc.maskCanvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, doc.maskCanvas.width, doc.maskCanvas.height);
  for (const layer of doc.maskLayers) {
    if (layer.enabled) ctx.drawImage(layer.canvas, 0, 0);
  }
  doc.maskRevision++;
}

export function hasVisibleMask(doc: EditorDocument): boolean {
  return doc.maskLayers.some((layer) => {
    if (!layer.enabled) return false;
    const ctx = layer.canvas.getContext('2d');
    if (!ctx) return false;
    const pixels = ctx.getImageData(0, 0, layer.canvas.width, layer.canvas.height).data;
    for (let index = 3; index < pixels.length; index += 4) {
      if (pixels[index] > 0) return true;
    }
    return false;
  });
}
