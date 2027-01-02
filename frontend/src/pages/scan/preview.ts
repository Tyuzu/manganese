import { div, p, span, svgElement } from '../../components/ui/dom';
import { FILTERS, type ScanTab, type ScannedPage } from './types';

export interface ScanPreviewDependencies {
  previewFrame: HTMLElement;
  getActivePage: () => ScannedPage | null;
  getActiveTab: () => ScanTab;
  getCameraActive: () => boolean;
  makeButton: (text: string, className: string, onClick: () => void) => HTMLButtonElement;
  onChooseFiles: () => void;
  renderCropOverlay: (wrapper: HTMLElement, image: HTMLImageElement, page: ScannedPage) => void;
}

export function createScanPreview({
  previewFrame,
  getActivePage,
  getActiveTab,
  getCameraActive,
  makeButton,
  onChooseFiles,
  renderCropOverlay,
}: ScanPreviewDependencies) {
  function computeCssFilter(page: ScannedPage): string {
    return [
      FILTERS[page.filter],
      `brightness(${page.brightness}%)`,
      `contrast(${page.contrast}%)`,
    ].filter(Boolean).join(' ');
  }

  function renderStagePreview() {
    if (getCameraActive()) return;

    previewFrame.replaceChildren();
    const page = getActivePage();

    if (!page) {
      previewFrame.append(
        div(
          { className: 'scan-dropzone' },
          svgElement(
            'svg',
            {
              class: 'scan-dropzone-icon',
              fill: 'none',
              stroke: 'currentColor',
              viewBox: '0 0 24 24',
              'stroke-width': '1.5',
            },
            svgElement('path', { d: 'M12 16V4m0 0L7 9m5-5 5 5M5 20h14' }),
          ),
          p({ className: 'scan-dropzone-title' }, 'No document selected'),
          p({ className: 'scan-dropzone-description' }, 'Upload an image or drag files into this area.'),
          makeButton('Choose files', 'scan-button scan-button-primary', onChooseFiles),
        ),
      );
      return;
    }

    const wrapper = div({ className: 'scan-image-wrapper' });
    const image = document.createElement('img');
    image.src = page.dataUrl;
    image.alt = page.name;
    image.className = 'scan-preview-image';
    image.draggable = false;
    image.style.filter = computeCssFilter(page);
    image.style.transform = `rotate(${page.rotation}deg) scaleX(${page.flipX ? -1 : 1})`;
    wrapper.append(image);

    if (page.watermarkText) {
      const watermark = div({ className: 'scan-watermark' }, span({}, page.watermarkText));
      watermark.style.opacity = String((page.watermarkOpacity ?? 15) / 100);
      wrapper.append(watermark);
    }

    if (page.signatureDataUrl) {
      const signature = document.createElement('img');
      signature.src = page.signatureDataUrl;
      signature.alt = 'Signature';
      signature.className = 'scan-preview-signature';
      wrapper.append(signature);
    }

    if (getActiveTab() === 'crop') {
      image.addEventListener('load', () => {
        if (wrapper.isConnected && image.isConnected) renderCropOverlay(wrapper, image, page);
      });
      if (image.complete) {
        requestAnimationFrame(() => renderCropOverlay(wrapper, image, page));
      }
    }

    previewFrame.append(wrapper);
  }

  return { computeCssFilter, renderStagePreview };
}
