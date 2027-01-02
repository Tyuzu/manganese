import { DEFAULT_FILTERS, type EditorDocument, type ProjectState } from './types';
import { clamp, normalizedRotation } from './renderer-geometry';

export function createId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'doc-' + Date.now() + '-' + Math.random().toString(36).slice(2);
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
    maskLayers: doc.maskLayers.map((layer) => ({
      id: layer.id,
      name: layer.name,
      enabled: layer.enabled,
      inverted: layer.inverted,
      feather: layer.feather,
    })),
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
