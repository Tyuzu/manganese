import { DEFAULT_FILTERS, type EditorDocument, type ExportMime, type Geometry, type ProjectState } from './types';

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function createId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'doc-' + Date.now() + '-' + Math.random().toString(36).slice(2);
}

export function normalizedRotation(rotation: number): number {
  return ((rotation % 360) + 360) % 360;
}

export function getGeometry(doc: ProjectState): Geometry {
  const crop = doc.crop || { x: 0, y: 0, width: doc.width, height: doc.height };
  const x = clamp(Math.round(crop.x), 0, doc.width - 1);
  const y = clamp(Math.round(crop.y), 0, doc.height - 1);
  const width = clamp(Math.round(crop.width), 1, doc.width - x);
  const height = clamp(Math.round(crop.height), 1, doc.height - y);
  const rotation = normalizedRotation(doc.rotation);
  const swapped = rotation === 90 || rotation === 270;

  return {
    crop: { x, y, width, height },
    width: swapped ? height : width,
    height: swapped ? width : height,
    rotation,
  };
}

export function stateFromDocument(doc: EditorDocument): ProjectState {
  return {
    id: doc.id,
    name: doc.name,
    width: doc.width,
    height: doc.height,
    filters: { ...doc.filters },
    adjustmentLayers: doc.adjustmentLayers.map((layer) => ({ ...layer, filters: { ...layer.filters } })),
    crop: doc.crop ? { ...doc.crop } : null,
    rotation: doc.rotation,
    flipX: doc.flipX,
    flipY: doc.flipY,
    zoom: doc.zoom,
    panX: doc.panX,
    panY: doc.panY,
    brushSize: doc.brushSize,
    brushHardness: doc.brushHardness,
    brushOpacity: doc.brushOpacity,
    brushFlow: doc.brushFlow,
    brushErase: doc.brushErase,
    maskTool: doc.maskTool,
    activeMaskId: doc.activeMaskId,
    maskLayers: doc.maskLayers.map((layer) => ({ id: layer.id, name: layer.name, enabled: layer.enabled, inverted: layer.inverted, feather: layer.feather })),
    maskEnabled: doc.maskEnabled,
    text: doc.text,
    straighten: doc.straighten,
    tone: {
      shadows: doc.tone.shadows ?? 0,
      highlights: doc.tone.highlights ?? 0,
      blacks: doc.tone.blacks ?? 0,
      whites: doc.tone.whites ?? 0,
      red: doc.tone.red ?? 0,
      green: doc.tone.green ?? 0,
      blue: doc.tone.blue ?? 0,
    },
    textFont: doc.textFont,
    textColor: doc.textColor,
    textOpacity: doc.textOpacity,
    textStroke: doc.textStroke,
    textShadow: doc.textShadow,
    comparison: doc.comparison,
  };
}

export function createDefaultProjectState(
  doc: Pick<ProjectState, 'id' | 'name' | 'width' | 'height'>,
  state?: Partial<ProjectState>
): ProjectState {
  return {
    id: state?.id ?? doc.id,
    name: state?.name ?? doc.name,
    width: doc.width,
    height: doc.height,
    filters: { ...DEFAULT_FILTERS, ...(state?.filters ?? {}) },
    adjustmentLayers: (state?.adjustmentLayers ?? []).map((layer) => ({
      ...layer,
      filters: { ...DEFAULT_FILTERS, ...(layer.filters ?? {}) },
    })),
    crop: state?.crop ? { ...state.crop } : null,
    rotation: normalizedRotation(state?.rotation ?? 0),
    flipX: !!state?.flipX,
    flipY: !!state?.flipY,
    zoom: clamp(state?.zoom ?? 1, 0.25, 4),
    panX: state?.panX ?? 0,
    panY: state?.panY ?? 0,
    brushSize: clamp(state?.brushSize ?? 32, 2, 200),
    brushHardness: clamp(state?.brushHardness ?? 80, 0, 100),
    brushOpacity: clamp(state?.brushOpacity ?? 100, 1, 100),
    brushFlow: clamp(state?.brushFlow ?? 100, 1, 100),
    brushErase: !!state?.brushErase,
    maskTool: state?.maskTool ?? 'brush',
    activeMaskId: state?.activeMaskId ?? 'mask-layer-1',
    maskLayers: state?.maskLayers?.length ? state.maskLayers.map((layer) => ({ ...layer })) : [
      { id: 'mask-layer-1', name: 'Mask 1', enabled: true, inverted: false, feather: 0 },
    ],
    maskEnabled: !!state?.maskEnabled,
    text: state?.text ?? '',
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
    textFont: state?.textFont ?? 'sans-serif',
    textColor: state?.textColor ?? '#ffffff',
    textOpacity: clamp(state?.textOpacity ?? 100, 0, 100),
    textStroke: state?.textStroke ?? 0,
    textShadow: state?.textShadow ?? 0,
    comparison: state?.comparison ?? 'none',
  };
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png', quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Canvas export failed.')), type, quality);
  });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error('Could not encode project asset.'));
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) throw new Error('Invalid embedded project asset.');
  const metadata = dataUrl.slice(0, comma);
  const base64 = dataUrl.slice(comma + 1);
  const match = metadata.match(/^data:([^;]+);base64$/);
  if (!match) throw new Error('Unsupported embedded project asset format.');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: match[1] });
}

export function mimeExtension(mime: string): string {
  switch (mime) {
    case 'image/jpeg': return 'jpg';
    case 'image/webp': return 'webp';
    case 'image/avif': return 'avif';
    default: return 'png';
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function decodeImageWithOrientation(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    const objectUrl = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.src = objectUrl;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext('2d', { alpha: true });
      if (!ctx) throw new Error('Could not create image decode fallback canvas.');
      ctx.drawImage(image, 0, 0);
      return await createImageBitmap(canvas);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export const DEFAULT_EXPORT_MIME: ExportMime = 'image/png';
