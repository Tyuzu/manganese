import { appStore } from '../../state/appState';
import { processMediaOnServer } from '../../api/api';
import type { ExportFormat, ScannerPageItem } from './types';

type PdfLibModule = {
  PDFDocument: {
    load: (data: ArrayBuffer) => Promise<any>;
    create: () => Promise<any>;
    embedPage: (page: any) => Promise<{ width: number; height: number }>;
    embedPng: (data: ArrayBuffer) => Promise<{ width: number; height: number }>;
    embedJpg: (data: ArrayBuffer) => Promise<{ width: number; height: number }>;
  };
  degrees: (angle: number) => any;
};

function getRotatedBounds(width: number, height: number, angle: number) {
  const radians = angle * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const corners = [
    [0, 0],
    [width * cos, width * sin],
    [-height * sin, height * cos],
    [width * cos - height * sin, width * sin + height * cos],
  ];
  const xs = corners.map(([x]) => x!);
  const ys = corners.map(([, y]) => y!);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  return {
    x: -minX,
    y: -minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export async function buildEditedPdf(
  pdfLib: PdfLibModule,
  sourceFile: File,
  sourceFileType: 'pdf' | 'image',
  pages: ScannerPageItem[],
  deskewAngle = 0,
): Promise<Uint8Array> {
  const output = await pdfLib.PDFDocument.create();
  const source = sourceFileType === 'pdf'
    ? await pdfLib.PDFDocument.load(await sourceFile.arrayBuffer())
    : null;
  const embeddedImage = sourceFileType === 'image'
    ? await (sourceFile.type === 'image/png'
      ? output.embedPng(await sourceFile.arrayBuffer())
      : output.embedJpg(await sourceFile.arrayBuffer()))
    : null;

  for (const pageItem of pages) {
    const sourceIndex = pageItem.sourcePageIndex ?? 0;

    if (source && (sourceIndex < 0 || sourceIndex >= source.getPageCount())) {
      throw new Error(`PDF page source index ${sourceIndex} is out of range`);
    }

    const sourcePage = source?.getPage(sourceIndex);
    const sourceSize = sourcePage?.getSize()
      ?? (embeddedImage
        ? { width: embeddedImage.width, height: embeddedImage.height }
        : { width: 612, height: 792 });
    const sourceRotation = sourcePage?.getRotation?.().angle ?? 0;
    const rotation = sourceRotation + pageItem.rotation + deskewAngle;
    // The preview's positive angle turns clockwise. PDF drawing coordinates have
    // an upward Y axis, so negate it to preserve the same apparent direction.
    const drawingAngle = -rotation;
    const bounds = getRotatedBounds(sourceSize.width, sourceSize.height, drawingAngle);
    const outputPage = output.addPage([bounds.width, bounds.height]);

    if (pageItem.isBlank) {
      continue;
    }

    if (source && sourcePage) {
      const embeddedPage = await output.embedPage(sourcePage);
      outputPage.drawPage(embeddedPage, {
        x: bounds.x,
        y: bounds.y,
        rotate: pdfLib.degrees(drawingAngle),
      });
    } else if (embeddedImage) {
      outputPage.drawImage(embeddedImage, {
        x: bounds.x,
        y: bounds.y,
        width: embeddedImage.width,
        height: embeddedImage.height,
        rotate: pdfLib.degrees(drawingAngle),
      });
    } else {
      throw new Error('No source content is available for this page');
    }
  }

  if (pages.length === 0) {
    output.addPage();
  }

  return output.save();
}

export interface PdfExportDependencies {
  getBaseName: () => string;
  getUploadedFile: () => File | null;
  getUploadedFileType: () => 'pdf' | 'image' | null;
  getPages: () => ScannerPageItem[];
  getOcrEnabled: () => boolean;
  getOcrLanguage: () => string;
  getDeskewAngle: () => number;
  getBrightness: () => number;
  getContrast: () => number;
  getGrayscale: () => number;
  getExtractedText: () => string;
  showToast: (message: string, variant?: 'info' | 'success') => void;
}

export function createPdfExporter({
  getBaseName,
  getUploadedFile,
  getUploadedFileType,
  getPages,
  getOcrEnabled,
  getOcrLanguage,
  getDeskewAngle,
  getBrightness,
  getContrast,
  getGrayscale,
  getExtractedText,
  showToast,
}: PdfExportDependencies) {
  function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');

    anchor.href = url;
    anchor.download = filename;

    document.body.append(anchor);
    anchor.click();
    anchor.remove();

    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function fileToDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Unable to read document'));
        }
      };

      reader.onerror = () => reject(
        reader.error || new Error('File read failed'),
      );

      reader.readAsDataURL(file);
    });
  }

  async function triggerExport(format: ExportFormat) {
    const uploadedFile = getUploadedFile();

    if (!uploadedFile) {
      showToast('Upload a document before exporting');
      return;
    }

    const baseName = getBaseName();

    if (format === 'txt') {
      const blob = new Blob([getExtractedText()], {
        type: 'text/plain;charset=utf-8',
      });

      downloadBlob(blob, `${baseName}-ocr.txt`);

      showToast('Text file exported', 'success');
      return;
    }

    const processingMode =
      appStore.getState().mediaProcessingMode ?? 'browser';

    if (processingMode === 'server') {
      try {
        const result = await processMediaOnServer({
          operation: 'pdf-export',
          mediaType: 'pdf',
          fileName: `${baseName}-edited.${format}`,
          file: uploadedFile,
          mode: 'server',
          metadata: {
            format,
            pageCount: getPages().length,
            ocrEnabled: getOcrEnabled(),
            language: getOcrLanguage(),
            deskewAngle: getDeskewAngle(),
            brightness: getBrightness(),
            contrast: getContrast(),
            grayscale: getGrayscale(),
            pages: getPages().map((page) => ({
              id: page.id,
              title: page.title,
              rotation: page.rotation,
              isBlank: page.isBlank ?? false,
            })),
          },
        });

        console.info('PDF export response:', result);

        showToast('Document sent for server processing', 'success');
        return;
      } catch (error) {
        console.error('PDF processing failed:', error);
        showToast('Server processing failed');
        return;
      }
    }

    const uploadedFileType = getUploadedFileType();

    if (format === 'pdf' && uploadedFileType) {
      try {
        const pdfLibUrl = 'https://esm.sh/pdf-lib@1.17.1';
        const pdfLib = await import(/* @vite-ignore */ pdfLibUrl) as PdfLibModule;
        const outputBytes = await buildEditedPdf(
          pdfLib,
          uploadedFile,
          uploadedFileType,
          getPages(),
          getDeskewAngle(),
        );
        const downloadBytes = new Uint8Array(outputBytes.byteLength);
        downloadBytes.set(outputBytes);

        downloadBlob(
          new Blob([downloadBytes.buffer], { type: 'application/pdf' }),
          `${baseName}-edited.pdf`,
        );

        showToast(
          'Edited PDF exported with page order, rotations, and fine deskew.',
          'success',
        );
      } catch (error) {
        console.error('PDF export failed:', error);
        showToast('PDF export failed. Please try again.');
      }

      return;
    }

    showToast('This export format requires server-side document conversion.');
  }

  return {
    triggerExport,
    downloadBlob,
    fileToDataUrl,
  };
}
