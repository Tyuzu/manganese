import type { EditorDocument, ExportMime, RenderResult } from './types';
import { getGeometry, mimeExtension, renderFallback, downloadBlob } from './renderer';
import type { WorkerRenderer } from './renderer';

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
          filters: { ...doc.filters },
          maskEnabled: doc.maskEnabled,
          isExport: true,
          mime,
          quality,
          text: doc.text,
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
