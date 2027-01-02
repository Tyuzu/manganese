import type { ScannedPage } from './types';
import { createId } from './utils';

export interface ScanUploadDependencies {
  getPages: () => ScannedPage[];
  setActivePageIndex: (index: number) => void;
  setCameraActive: (active: boolean) => void;
  isDestroyed: () => boolean;
  renderAll: () => void;
  persistState: () => void;
  setStatus: (message: string) => void;
}

export function createScanUploadController({
  getPages,
  setActivePageIndex,
  setCameraActive,
  isDestroyed,
  renderAll,
  persistState,
  setStatus,
}: ScanUploadDependencies) {
  function addPageFromDataUrl(dataUrl: string, name?: string) {
    const pages = getPages();
    const page: ScannedPage = {
      id: createId(),
      name: name || `Page ${pages.length + 1}`,
      dataUrl,
      filter: 'magic',
      rotation: 0,
      flipX: false,
      brightness: 100,
      contrast: 100,
      corners: [
        { x: 0.1, y: 0.1 },
        { x: 0.9, y: 0.1 },
        { x: 0.9, y: 0.9 },
        { x: 0.1, y: 0.9 },
      ],
      signatureDataUrl: null,
      watermarkText: '',
      watermarkOpacity: 15,
      extractedText: '',
    };

    pages.push(page);
    setActivePageIndex(pages.length - 1);
    setCameraActive(false);
    renderAll();
    persistState();
    setStatus(`Added ${page.name}`);
  }

  function processFiles(fileList: FileList | File[] | null) {
    if (!fileList?.length) return;

    for (const file of Array.from(fileList)) {
      if (!file.type.startsWith('image/')) {
        setStatus(file.type === 'application/pdf'
          ? 'PDF import requires page rasterization support'
          : `Unsupported file: ${file.name}`);
        continue;
      }

      const reader = new FileReader();
      reader.onload = () => {
        if (isDestroyed()) return;
        if (typeof reader.result === 'string') {
          addPageFromDataUrl(reader.result, file.name.replace(/\.[^/.]+$/, ''));
        }
      };
      reader.onerror = () => {
        if (!isDestroyed()) setStatus(`Failed to read ${file.name}`);
      };
      reader.readAsDataURL(file);
    }
  }

  return { addPageFromDataUrl, processFiles };
}
