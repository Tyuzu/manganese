import type { MergeQueueItem, ScanPreset, ScannerPageItem } from './types';
import { createId } from './utils';

async function importRemote<T>(url: string): Promise<T> {
  return await import(/* @vite-ignore */ url);
}

let pdfJsModulePromise: Promise<any> | null = null;

export async function getPdfJsModule() {
  if (!pdfJsModulePromise) {
    pdfJsModulePromise = importRemote<any>('https://esm.sh/pdfjs-dist@6.5.438').then((pdfjsModule) => {
      pdfjsModule.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsModule.version}/pdf.worker.min.mjs`;
      return pdfjsModule;
    });
  }
  return pdfJsModulePromise;
}

export async function parsePdfScannerFile(file: File): Promise<{
  fileType: 'pdf' | 'image';
  pdfDocument: any;
  pages: ScannerPageItem[];
}> {
  const isPdf = file.type === 'application/pdf'
    || file.name.toLowerCase().endsWith('.pdf');
  const isImage = file.type.startsWith('image/');

  if (!isPdf && !isImage) {
    throw new Error('Unsupported file format');
  }

  if (isImage) {
    return {
      fileType: 'image',
      pdfDocument: null,
      pages: [{
        id: createId('page'),
        title: `${file.name} (Scan)`,
        rotation: 0,
        sourcePageIndex: 0,
      }],
    };
  }

  const arrayBuffer = await file.arrayBuffer();
  const pdfjsModule = await getPdfJsModule();
  const pdfDocument = await pdfjsModule.getDocument({ data: arrayBuffer }).promise;

  return {
    fileType: 'pdf',
    pdfDocument,
    pages: Array.from({ length: pdfDocument.numPages }, (_, index) => ({
      id: createId('page'),
      title: `Page ${index + 1}`,
      rotation: 0,
      sourcePageIndex: index,
    })),
  };
}

export interface PdfDocumentLoaderDependencies {
  getUploadedFileUrl: () => string | null;
  setUploadedFile: (file: File) => void;
  setUploadedFileName: (name: string) => void;
  setUploadedFileUrl: (url: string) => void;
  setUploadedFileType: (type: 'pdf' | 'image') => void;
  setPdfDocument: (document: any) => void;
  setPages: (pages: ScannerPageItem[]) => void;
  setSelectedPageIndex: (index: number) => void;
  setBrightness: (value: number) => void;
  setContrast: (value: number) => void;
  setGrayscale: (value: number) => void;
  setDeskewAngle: (value: number) => void;
  setZoomLevel: (value: number) => void;
  setScanPreset: (value: ScanPreset) => void;
  setExtractedText: (value: string) => void;
  getOcrLanguage: () => string;
  isDestroyed: () => boolean;
  refresh: () => Promise<void>;
  showToast: (message: string, variant?: 'success') => void;
}

export function createPdfDocumentLoader({
  getUploadedFileUrl,
  setUploadedFile,
  setUploadedFileName,
  setUploadedFileUrl,
  setUploadedFileType,
  setPdfDocument,
  setPages,
  setSelectedPageIndex,
  setBrightness,
  setContrast,
  setGrayscale,
  setDeskewAngle,
  setZoomLevel,
  setScanPreset,
  setExtractedText,
  getOcrLanguage,
  isDestroyed,
  refresh,
  showToast,
}: PdfDocumentLoaderDependencies) {
  let loadGeneration = 0;

  async function loadDocumentFile(file: File) {
    const generation = ++loadGeneration;
    let parsedDocument;
    try {
      parsedDocument = await parsePdfScannerFile(file);
    } catch (error) {
      if (error instanceof Error && error.message === 'Unsupported file format') {
        showToast(error.message);
      } else {
        console.error('Failed to parse PDF file', error);
        showToast('Could not parse PDF document');
      }
      return;
    }

    if (generation !== loadGeneration || isDestroyed()) return;

    const nextFileUrl = URL.createObjectURL(file);
    const previousFileUrl = getUploadedFileUrl();
    if (previousFileUrl) URL.revokeObjectURL(previousFileUrl);

    setUploadedFile(file);
    setUploadedFileName(file.name);
    setUploadedFileUrl(nextFileUrl);
    setUploadedFileType(parsedDocument.fileType);
    setPdfDocument(parsedDocument.pdfDocument);
    setPages(parsedDocument.pages);
    setSelectedPageIndex(0);
    setBrightness(100);
    setContrast(100);
    setGrayscale(0);
    setDeskewAngle(0);
    setZoomLevel(100);
    setScanPreset('original');
    setExtractedText([
      `DOCUMENT: ${file.name}`,
      `PROCESSED: ${new Date().toLocaleString()}`,
      `LANGUAGE: ${getOcrLanguage().toUpperCase()}`,
      '',
      'Click "Run OCR" to perform text extraction.',
    ].join('\n'));

    await refresh();
    if (!isDestroyed()) showToast(`Loaded ${file.name}`, 'success');
  }

  return { loadDocumentFile };
}

export async function mergeScannerDocuments(
  baseFile: File,
  fileName: string,
  queue: MergeQueueItem[],
  currentPages: ScannerPageItem[],
): Promise<{
  file: File;
  pdfDocument: any;
  pages: ScannerPageItem[];
}> {
  const { PDFDocument } = await importRemote<any>('https://esm.sh/pdf-lib@1.17.1');
  const baseArrayBuffer = await baseFile.arrayBuffer();
  const mergedPdfDoc = await PDFDocument.load(baseArrayBuffer);
  const pages = currentPages.map((page) => ({ ...page }));

  for (const queueItem of queue) {
    const itemBuffer = await queueItem.file.arrayBuffer();
    if (queueItem.file.type === 'application/pdf'
      || queueItem.name.toLowerCase().endsWith('.pdf')) {
      const externalPdf = await PDFDocument.load(itemBuffer);
      const sourceOffset = mergedPdfDoc.getPageCount();
      const copiedPages = await mergedPdfDoc.copyPages(
        externalPdf,
        externalPdf.getPageIndices(),
      );
      copiedPages.forEach((page: any, index: number) => {
        mergedPdfDoc.addPage(page);
        pages.push({
          id: createId('page'),
          title: `${queueItem.name} — Page ${index + 1}`,
          rotation: 0,
          sourcePageIndex: sourceOffset + index,
        });
      });
    } else {
      let embeddedImage;
      if (queueItem.file.type === 'image/png') {
        embeddedImage = await mergedPdfDoc.embedPng(itemBuffer);
      } else {
        embeddedImage = await mergedPdfDoc.embedJpg(itemBuffer);
      }
      const page = mergedPdfDoc.addPage([embeddedImage.width, embeddedImage.height]);
      page.drawImage(embeddedImage, {
        x: 0,
        y: 0,
        width: embeddedImage.width,
        height: embeddedImage.height,
      });
      pages.push({
        id: createId('page'),
        title: queueItem.name,
        rotation: 0,
        sourcePageIndex: mergedPdfDoc.getPageCount() - 1,
      });
    }
  }

  const mergedPdfBytes = await mergedPdfDoc.save();
  const blob = new Blob([new Uint8Array(mergedPdfBytes)], { type: 'application/pdf' });
  const file = new File([blob], fileName || 'merged-document.pdf', {
    type: 'application/pdf',
  });
  const pdfjsModule = await getPdfJsModule();
  const pdfDocument = await pdfjsModule.getDocument({
    data: await file.arrayBuffer(),
  }).promise;

  return { file, pdfDocument, pages };
}

export interface PdfMergeActionDependencies {
  getQueue: () => MergeQueueItem[];
  setQueue: (queue: MergeQueueItem[]) => void;
  getUploadedFile: () => File | null;
  getUploadedFileName: () => string | null;
  getUploadedFileUrl: () => string | null;
  setUploadedFile: (file: File) => void;
  setUploadedFileName: (name: string) => void;
  setUploadedFileUrl: (url: string) => void;
  setUploadedFileType: (type: 'pdf' | 'image') => void;
  setPdfDocument: (document: any) => void;
  getPages: () => ScannerPageItem[];
  setPages: (pages: ScannerPageItem[]) => void;
  setSelectedPageIndex: (index: number) => void;
  isDestroyed: () => boolean;
  refresh: () => Promise<void>;
  showToast: (message: string, variant?: 'info' | 'success') => void;
}

export function createPdfMergeAction({
  getQueue,
  setQueue,
  getUploadedFile,
  getUploadedFileName,
  getUploadedFileUrl,
  setUploadedFile,
  setUploadedFileName,
  setUploadedFileUrl,
  setUploadedFileType,
  setPdfDocument,
  getPages,
  setPages,
  setSelectedPageIndex,
  isDestroyed,
  refresh,
  showToast,
}: PdfMergeActionDependencies) {
  async function mergeDocuments() {
    const baseFile = getUploadedFile();
    const queuedFiles = [...getQueue()];
    if (!queuedFiles.length || !baseFile) return;

    try {
      showToast('Merging documents...', 'info');
      const merged = await mergeScannerDocuments(
        baseFile,
        getUploadedFileName() || 'merged-document.pdf',
        queuedFiles,
        getPages(),
      );

      if (isDestroyed() || getUploadedFile() !== baseFile) return;

      const nextFileUrl = URL.createObjectURL(merged.file);
      const previousFileUrl = getUploadedFileUrl();
      if (previousFileUrl) URL.revokeObjectURL(previousFileUrl);

      setUploadedFile(merged.file);
      setUploadedFileName(merged.file.name);
      setUploadedFileUrl(nextFileUrl);
      setUploadedFileType('pdf');
      setPdfDocument(merged.pdfDocument);
      setPages(merged.pages);
      const mergedQueueIds = new Set(queuedFiles.map((item) => item.id));
      setQueue(getQueue().filter((item) => !mergedQueueIds.has(item.id)));
      setSelectedPageIndex(merged.pages.length - 1);

      await refresh();
      if (!isDestroyed()) showToast('Documents merged successfully!', 'success');
    } catch (error) {
      console.error('Merge failure:', error);
      if (!isDestroyed()) showToast('Failed to merge documents');
    }
  }

  return { mergeDocuments };
}
