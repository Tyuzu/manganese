import { DEFAULT_FILTERS, type CropRect, type EditorDocument, type FilterState, type ProjectState } from './types';
import { clamp, getGeometry, normalizedRotation } from './renderer-geometry';
import { createId } from './project-state';
import { decodeImageWithOrientation } from './renderer-assets';

export async function createDocumentFromBlob(
  blob: Blob,
  name: string,
  state?: Partial<ProjectState>,
  maskBlob?: Blob | null,
): Promise<EditorDocument> {
  const bitmap = await decodeImageWithOrientation(blob);

  const doc: EditorDocument = {
    id: state?.id || createId(),
    name: state?.name || name,
    width: bitmap.width,
    height: bitmap.height,
    filters: { ...DEFAULT_FILTERS, ...(state?.filters || {}) } as FilterState,
    adjustmentLayers: (state?.adjustmentLayers || []).map((layer) => ({
      id: layer.id || createId(),
      name: layer.name || 'Adjustment',
      enabled: layer.enabled !== false,
      filters: { ...DEFAULT_FILTERS, ...(layer.filters || {}) },
    })),
    crop: state?.crop ? { ...state.crop } : null,
    rotation: normalizedRotation(state?.rotation ?? 0),
    flipX: !!state?.flipX,
    flipY: !!state?.flipY,
    zoom: clamp(state?.zoom || 1, 0.25, 4),
    panX: state?.panX ?? 0,
    panY: state?.panY ?? 0,
    brushSize: clamp(state?.brushSize || 32, 2, 200),
    maskEnabled: !!state?.maskEnabled,
    text: state?.text || '',
    straighten: state?.straighten ?? 0,
    tone: {
      shadows: state?.tone?.shadows ?? 0,
      highlights: state?.tone?.highlights ?? 0,
      blacks: state?.tone?.blacks ?? 0,
      whites: state?.tone?.whites ?? 0,
      red: state?.tone?.red ?? 0,
      green: state?.tone?.green ?? 0,
      blue: state?.tone?.blue ?? 0,
    },
    textFont: state?.textFont || 'Inter',
    textColor: state?.textColor || '#ffffff',
    textOpacity: state?.textOpacity ?? 100,
    textStroke: state?.textStroke ?? 0,
    textShadow: state?.textShadow ?? 0,
    comparison: state?.comparison || 'none',
    source: blob,
    bitmap,
    maskCanvas: document.createElement('canvas'),
    maskLayers: [],
    hasMask: false,
    maskRevision: 0,
    revision: 0,
    brushHardness: clamp(state?.brushHardness ?? 80, 0, 100),
    brushOpacity: clamp(state?.brushOpacity ?? 100, 1, 100),
    brushFlow: clamp(state?.brushFlow ?? 100, 1, 100),
    brushErase: !!state?.brushErase,
    maskTool: state?.maskTool || 'brush',
    activeMaskId: '',
  };

  const geometry = getGeometry(doc);
  doc.maskCanvas.width = geometry.width;
  doc.maskCanvas.height = geometry.height;

  doc.maskLayers = (state?.maskLayers?.length ? state.maskLayers : [{
    id: 'mask-layer-1',
    name: 'Mask 1',
    enabled: true,
    inverted: false,
    feather: 0,
  }]).map((layer) => {
    const canvas = document.createElement('canvas');
    canvas.width = geometry.width;
    canvas.height = geometry.height;
    return { id: layer.id, name: layer.name, enabled: layer.enabled !== false,
      inverted: !!layer.inverted, feather: clamp(layer.feather ?? 0, 0, 100), canvas, history: [] };
  });

  doc.activeMaskId = state?.activeMaskId || doc.maskLayers[0].id;

  if (maskBlob) {
    const maskBitmap = await createImageBitmap(maskBlob);
    const maskContext = doc.maskCanvas.getContext('2d');
    const activeLayer = doc.maskLayers.find((layer) => layer.id === doc.activeMaskId) || doc.maskLayers[0];
    const layerContext = activeLayer.canvas.getContext('2d');

    maskContext?.drawImage(maskBitmap, 0, 0, doc.maskCanvas.width, doc.maskCanvas.height);
    layerContext?.drawImage(maskBitmap, 0, 0, activeLayer.canvas.width, activeLayer.canvas.height);
    maskBitmap.close();
    doc.hasMask = true;
  }

  return doc;
}

export function resizeMaskCanvas(doc: EditorDocument, preserve = true): void {
  const geometry = getGeometry(doc);

  if (doc.maskCanvas.width === geometry.width && doc.maskCanvas.height === geometry.height) return;

  const oldCanvas = doc.maskCanvas;
  const newCanvas = document.createElement('canvas');
  newCanvas.width = geometry.width;
  newCanvas.height = geometry.height;

  const context = newCanvas.getContext('2d');

  if (context && preserve && doc.hasMask) {
    context.drawImage(oldCanvas, 0, 0, oldCanvas.width, oldCanvas.height, 0, 0, newCanvas.width, newCanvas.height);
  }

  doc.maskCanvas = newCanvas;

  for (const layer of doc.maskLayers) {
    const oldLayerCanvas = layer.canvas;
    const resizedLayerCanvas = document.createElement('canvas');
    resizedLayerCanvas.width = geometry.width;
    resizedLayerCanvas.height = geometry.height;
    const layerContext = resizedLayerCanvas.getContext('2d');
    if (layerContext && preserve) {
      layerContext.drawImage(oldLayerCanvas, 0, 0, oldLayerCanvas.width, oldLayerCanvas.height, 0, 0, geometry.width, geometry.height);
    }
    layer.canvas = resizedLayerCanvas;
  }

  doc.maskRevision++;
}

export function getPreviewDimensions(doc: EditorDocument): { width: number; height: number } {
  const geometry = getGeometry(doc);
  const fit = Math.min(1, 1080 / geometry.width, 720 / geometry.height);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const scale = Math.min(1, 3072 / Math.max(geometry.width, geometry.height), Math.max(0.05, fit * doc.zoom * dpr));

  return {
    width: Math.max(1, Math.round(geometry.width * scale)),
    height: Math.max(1, Math.round(geometry.height * scale)),
  };
}

export function previewCacheKey(doc: EditorDocument, width: number, height: number): string {
  return JSON.stringify({
    id: doc.id,
    width,
    height,
    filters: doc.filters,
    crop: doc.crop,
    rotation: doc.rotation,
    flipX: doc.flipX,
    flipY: doc.flipY,
    maskEnabled: doc.maskEnabled,
    maskRevision: doc.maskRevision,
    hasMask: doc.hasMask,
    text: doc.text,
    revision: doc.revision,
  });
}

export function readCropInputs(root: HTMLElement, doc: EditorDocument): CropRect | null {
  const xInput = root.querySelector<HTMLInputElement>('[data-role="crop-x"]');
  const yInput = root.querySelector<HTMLInputElement>('[data-role="crop-y"]');
  const widthInput = root.querySelector<HTMLInputElement>('[data-role="crop-width"]');
  const heightInput = root.querySelector<HTMLInputElement>('[data-role="crop-height"]');

  if (!xInput || !yInput || !widthInput || !heightInput) return null;

  const x = Number(xInput.value);
  const y = Number(yInput.value);
  const width = Number(widthInput.value);
  const height = Number(heightInput.value);

  if (![x, y, width, height].every(Number.isFinite)) return null;

  const left = clamp(Math.round(x), 0, doc.width - 1);
  const top = clamp(Math.round(y), 0, doc.height - 1);

  return {
    x: left,
    y: top,
    width: clamp(Math.round(width), 1, doc.width - left),
    height: clamp(Math.round(height), 1, doc.height - top),
  };
}
