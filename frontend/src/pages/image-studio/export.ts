import type { EditorDocument, ExportMime, FilterState, RenderResult } from './types';
import { getGeometry } from './renderer-geometry';
import { mimeExtension, downloadBlob } from './renderer-assets';
import { renderFallback } from './fallback-renderer';
import type { WorkerRenderer } from './worker-renderer';

export async function exportImage(
  doc: EditorDocument,
  renderer: WorkerRenderer,
  mime: ExportMime,
  quality: number,
  onProgress?: (message: string) => void,
): Promise<RenderResult> {
  const geometry = getGeometry(doc);
  let maskBitmap: ImageBitmap | null = null;

  if (doc.hasMask && doc.maskEnabled) {
    maskBitmap = await createImageBitmap(doc.maskCanvas);
  }

  const filters: FilterState = { ...doc.filters };
  for (const layer of doc.adjustmentLayers) {
    if (!layer.enabled) continue;
    for (const key of Object.keys(filters) as Array<keyof FilterState>) {
      filters[key] = filters[key] + layer.filters[key];
      if (key === 'blur') filters[key] = Math.max(0, Math.min(20, filters[key]));
      else if (key === 'vignette') filters[key] = Math.max(0, Math.min(100, filters[key]));
      else filters[key] = Math.max(-100, Math.min(100, filters[key]));
    }
  }

  try {
    if (renderer.available) {
      const render = renderer.render(
        {
          docId: doc.id,
          width: geometry.width,
          height: geometry.height,
          crop: geometry.crop,
          rotation: doc.rotation,
          flipX: doc.flipX,
          flipY: doc.flipY,
          filters: { ...filters },
          maskEnabled: doc.maskEnabled,
          isExport: true,
          mime,
          quality,
          text: doc.text,
          tone: { ...doc.tone },
          textFont: doc.textFont,
          textColor: doc.textColor,
          textOpacity: doc.textOpacity,
          textStroke: doc.textStroke,
          textShadow: doc.textShadow,
        },
        maskBitmap,
        (progress) => onProgress?.('Exporting… ' + Math.round(progress * 100) + '%'),
      );

      maskBitmap = null;
      return await render.promise;
    }

    return await renderFallback(doc, geometry.width, geometry.height, maskBitmap, mime, quality);
  } finally {
    maskBitmap?.close();
  }
}

export function downloadRenderResult(doc: EditorDocument, result: RenderResult, mime: ExportMime): void {
  if (!result.blob) throw new Error('The renderer did not return an export file.');

  const actualMime = result.blob.type || mime;
  const extension = mimeExtension(actualMime);
  const filename = doc.name.replace(/\.[^.]+$/, '') + '-edited.' + extension;
  downloadBlob(result.blob, filename);
}
