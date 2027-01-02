import { DEFAULT_FILTERS, type EditorDocument, type FilterState } from './types';
import { clamp } from './renderer-geometry';

export function mergeAdjustmentFilters(doc: EditorDocument): FilterState {
  const result = { ...doc.filters };

  for (const layer of doc.adjustmentLayers) {
    if (!layer.enabled) continue;

    for (const key of Object.keys(result) as Array<keyof FilterState>) {
      result[key] += layer.filters[key];

      if (key === 'blur') result[key] = clamp(result[key], 0, 20);
      else if (key === 'vignette') result[key] = clamp(result[key], 0, 100);
      else result[key] = clamp(result[key], -100, 100);
    }
  }

  return result;
}

export const PRESETS: Record<string, Partial<FilterState>> = {
  vintage: { brightness: -8, contrast: 12, saturation: -18, temperature: 18, vignette: 32 },
  portrait: { brightness: 8, contrast: 6, saturation: -6, exposure: 4, vignette: 8 },
  vivid: { contrast: 18, saturation: 35, exposure: 5 },
  monochrome: { saturation: -100, contrast: 12 },
  warm: { temperature: 35, saturation: 8, brightness: 3 },
  cool: { temperature: -35, saturation: 4, contrast: 6 },
  none: {},
};

export function resetDocumentEdits(doc: EditorDocument): void {
  doc.filters = { ...DEFAULT_FILTERS };
  doc.crop = null;
  doc.rotation = 0;
  doc.flipX = false;
  doc.flipY = false;
  doc.zoom = 1;
  doc.panX = 0;
  doc.panY = 0;
}
