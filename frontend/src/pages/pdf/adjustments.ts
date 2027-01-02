import type { ScanPreset, ScannerPageItem } from './types';

export interface PdfAdjustmentDependencies {
  getPages: () => ScannerPageItem[];
  setPages: (pages: ScannerPageItem[]) => void;
  setBrightness: (value: number) => void;
  setContrast: (value: number) => void;
  setGrayscale: (value: number) => void;
  setScanPreset: (value: ScanPreset) => void;
  setDeskewAngle: (value: number) => void;
  setZoomLevel: (value: number) => void;
  applyVisualTransforms: () => void;
  renderToolControls: () => void;
  showToast: (message: string, variant?: 'success') => void;
}

export function createPdfAdjustmentActions({
  getPages,
  setPages,
  setBrightness,
  setContrast,
  setGrayscale,
  setScanPreset,
  setDeskewAngle,
  setZoomLevel,
  applyVisualTransforms,
  renderToolControls,
  showToast,
}: PdfAdjustmentDependencies) {
  function applyScanPreset(preset: ScanPreset) {
    setScanPreset(preset);

    if (preset === 'original') {
      setBrightness(100);
      setContrast(100);
      setGrayscale(0);
    } else if (preset === 'magic') {
      setBrightness(112);
      setContrast(132);
      setGrayscale(0);
    } else {
      setBrightness(115);
      setContrast(175);
      setGrayscale(100);
    }

    applyVisualTransforms();
    renderToolControls();
  }

  function resetEditor() {
    setDeskewAngle(0);
    setZoomLevel(100);
    setBrightness(100);
    setContrast(100);
    setGrayscale(0);
    setScanPreset('original');
    setPages(getPages().map((page) => ({ ...page, rotation: 0 })));
    applyVisualTransforms();
    renderToolControls();
    showToast('Adjustments reset', 'success');
  }

  return { applyScanPreset, resetEditor };
}
