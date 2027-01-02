import type { ScannedPage } from './types';

type OcrWorker = {
  recognize: (image: string) => Promise<{ data: { text: string } }>;
  terminate: () => Promise<unknown>;
};

export interface ScanOcrDependencies {
  getActivePage: () => ScannedPage | null;
  getPages: () => ScannedPage[];
  getDestroyed: () => boolean;
  getIsProcessing: () => boolean;
  setIsProcessing: (value: boolean) => void;
  renderToolControls: () => void;
  persistState: () => void;
  setStatus: (message: string) => void;
}

export function createScanOcrController({
  getActivePage,
  getPages,
  getDestroyed,
  getIsProcessing,
  setIsProcessing,
  renderToolControls,
  persistState,
  setStatus,
}: ScanOcrDependencies) {
  let worker: OcrWorker | null = null;
  let requestId = 0;

  async function runOcr() {
    const page = getActivePage();
    if (!page) {
      setStatus('No page selected');
      return;
    }
    if (getIsProcessing()) return;

    const pageId = page.id;
    const currentRequestId = ++requestId;
    setIsProcessing(true);
    renderToolControls();
    setStatus('Initializing OCR...');

    try {
      if (!worker) {
        const { createWorker } = await import('tesseract.js');
        const initializedWorker = await createWorker('eng');
        if (getDestroyed() || currentRequestId !== requestId) {
          await initializedWorker.terminate();
          return;
        }
        worker = initializedWorker;
      }
      if (getDestroyed() || currentRequestId !== requestId) return;

      setStatus('Recognizing text...');
      const result = await worker.recognize(page.dataUrl);
      const originalPage = getPages().find((item) => item.id === pageId);
      if (!originalPage || getDestroyed()) return;

      originalPage.extractedText = result.data.text.trim() || 'No text detected.';
      persistState();
      setStatus('OCR completed');
    } catch (error) {
      console.error('OCR failed:', error);
      setStatus('OCR recognition failed');
    } finally {
      setIsProcessing(false);
      if (!getDestroyed()) renderToolControls();
    }
  }

  async function dispose() {
    requestId++;
    const currentWorker = worker;
    worker = null;
    if (currentWorker) await currentWorker.terminate();
  }

  return { runOcr, dispose };
}
