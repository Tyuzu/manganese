import type { ScannedPage } from './types';

export interface ScanPageAdjustmentDependencies {
  getActivePage: () => ScannedPage | null;
  renderStagePreview: () => void;
  renderAll: () => void;
  persistState: () => void;
  setStatus: (message: string) => void;
  flashButton: HTMLButtonElement;
  setFlashEnabled: (enabled: boolean) => void;
}

export function createScanPageAdjustments({
  getActivePage,
  renderStagePreview,
  renderAll,
  persistState,
  setStatus,
  flashButton,
  setFlashEnabled,
}: ScanPageAdjustmentDependencies) {
  function rotateActivePage(degrees: number) {
    const page = getActivePage();
    if (!page) {
      setStatus('No page selected');
      return;
    }

    page.rotation = (page.rotation + degrees + 360) % 360;
    renderStagePreview();
    persistState();
    setStatus(`Rotation: ${page.rotation}°`);
  }

  function flipActivePage() {
    const page = getActivePage();
    if (!page) {
      setStatus('No page selected');
      return;
    }

    page.flipX = !page.flipX;
    renderStagePreview();
    persistState();
    setStatus(page.flipX ? 'Flipped horizontally' : 'Flip removed');
  }

  function resetEditor() {
    setFlashEnabled(false);
    flashButton.textContent = 'Flash off';
    flashButton.classList.remove('is-flash-active');

    const page = getActivePage();
    if (!page) {
      setStatus('Waiting for upload');
      return;
    }

    page.filter = 'original';
    page.rotation = 0;
    page.flipX = false;
    page.brightness = 100;
    page.contrast = 100;
    page.signatureDataUrl = null;
    page.watermarkText = '';
    page.watermarkOpacity = 15;
    page.extractedText = '';
    page.corners = [
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.9, y: 0.9 },
      { x: 0.1, y: 0.9 },
    ];

    renderAll();
    persistState();
    setStatus('Current page reset');
  }

  return { rotateActivePage, flipActivePage, resetEditor };
}
