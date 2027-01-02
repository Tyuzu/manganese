import { div, p, span } from '../../components/ui/dom';
import type { ScannerPageItem } from './types';
import { createIcon } from './utils';

export interface PdfPreviewDependencies {
  previewContainer: HTMLElement;
  pageCounter: HTMLElement;
  documentName: HTMLElement;
  zoomLabel: HTMLElement;
  onUpload: () => void;
  getUploadedFileUrl: () => string | null;
  getUploadedFileName: () => string | null;
  getUploadedFileType: () => 'pdf' | 'image' | null;
  getPdfDocument: () => any;
  getPages: () => ScannerPageItem[];
  getActivePage: () => ScannerPageItem | null;
  getSelectedPageIndex: () => number;
  getZoomLevel: () => number;
  getDeskewAngle: () => number;
  getBrightness: () => number;
  getContrast: () => number;
  getGrayscale: () => number;
  showToast: (message: string) => void;
}

export function createPdfPreview({
  previewContainer,
  pageCounter,
  documentName,
  zoomLabel,
  onUpload,
  getUploadedFileUrl,
  getUploadedFileName,
  getUploadedFileType,
  getPdfDocument,
  getPages,
  getActivePage,
  getSelectedPageIndex,
  getZoomLevel,
  getDeskewAngle,
  getBrightness,
  getContrast,
  getGrayscale,
  showToast,
}: PdfPreviewDependencies) {
  const uploadIcon = div(
    { className: 'pdf-upload-icon' },
    createIcon('upload'),
  );
  let renderGeneration = 0;

  function renderEmptyDropzone() {
    previewContainer.replaceChildren();

    previewContainer.append(
      div(
        {
          className: 'pdf-dropzone',
          onclick: onUpload,
        },
        uploadIcon,
        p({ className: 'pdf-dropzone-title' }, 'No document loaded'),
        p(
          { className: 'pdf-dropzone-description' },
          'Drop a PDF or image here, or browse your files',
        ),
        div(
          { className: 'pdf-supported-formats' },
          'PDF',
          span({}, '·'),
          'PNG',
          span({}, '·'),
          'JPG',
          span({}, '·'),
          'WEBP',
        ),
      ),
    );
  }

  async function renderDocumentPreview() {
    const generation = ++renderGeneration;
    const pdfDocument = getPdfDocument();
    const pages = getPages();
    const pageItems = getActivePage();

    pageCounter.textContent = pages.length > 0
      ? `Page ${getSelectedPageIndex() + 1} / ${pages.length}`
      : 'No pages loaded';
    documentName.textContent = getUploadedFileName() || 'Untitled document';

    const uploadedFileUrl = getUploadedFileUrl();
    const uploadedFileType = getUploadedFileType();

    if (!uploadedFileUrl || !uploadedFileType) {
      renderEmptyDropzone();
      return;
    }

    previewContainer.replaceChildren();

    const wrapper = div({
      className: 'pdf-document-canvas-wrapper',
      id: 'active-document-canvas',
    });

    if (pageItems?.isBlank) {
      wrapper.append(
        div(
          { className: 'pdf-blank-page' },
          span({ className: 'pdf-blank-page-title' }, pageItems.title),
          span({ className: 'pdf-blank-page-description' }, 'Blank page'),
        ),
      );
    } else if (uploadedFileType === 'image') {
      const image = document.createElement('img');
      image.src = uploadedFileUrl;
      image.alt = getUploadedFileName() || 'Scanned document';
      image.className = 'pdf-document-image';
      wrapper.append(image);
    } else if (pdfDocument) {
      try {
        const pageNumber = Math.min(
          (pageItems?.sourcePageIndex ?? getSelectedPageIndex()) + 1,
          pdfDocument.numPages,
        );
        const pdfPage = await pdfDocument.getPage(pageNumber);
        const viewport = pdfPage.getViewport({ scale: 1.5 });
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');

        canvas.height = viewport.height;
        canvas.width = viewport.width;
        canvas.className = 'pdf-rendered-canvas';

        if (context) {
          await pdfPage.render({
            canvas,
            canvasContext: context,
            viewport,
          }).promise;
        }

        wrapper.append(canvas);
      } catch (error) {
        if (generation !== renderGeneration) return;
        console.error('Failed to render PDF page via PDF.js', error);
        showToast('Error rendering PDF page');
      }
    }

    if (generation !== renderGeneration) return;
    previewContainer.append(wrapper);
    applyVisualTransforms();
  }

  function applyVisualTransforms() {
    const wrapper = previewContainer.querySelector(
      '#active-document-canvas',
    ) as HTMLElement | null;

    zoomLabel.textContent = `${getZoomLevel()}%`;

    if (!wrapper) return;

    const pageRotation = getActivePage()?.rotation ?? 0;
    const totalRotation = pageRotation + getDeskewAngle();
    const content = wrapper.firstElementChild as HTMLCanvasElement | HTMLImageElement | HTMLElement | null;

    if (content) {
      const contentWidth = content instanceof HTMLCanvasElement
        ? content.width
        : content instanceof HTMLImageElement
          ? content.naturalWidth
          : content.offsetWidth || 612;
      const contentHeight = content instanceof HTMLCanvasElement
        ? content.height
        : content instanceof HTMLImageElement
          ? content.naturalHeight
          : content.offsetHeight || 792;
      const radians = totalRotation * Math.PI / 180;
      const rotatedWidth = Math.abs(contentWidth * Math.cos(radians))
        + Math.abs(contentHeight * Math.sin(radians));
      const rotatedHeight = Math.abs(contentWidth * Math.sin(radians))
        + Math.abs(contentHeight * Math.cos(radians));
      const availableWidth = Math.max(1, previewContainer.clientWidth - 48);
      const availableHeight = Math.max(1, previewContainer.clientHeight - 48);
      const fitScale = Math.min(
        availableWidth / rotatedWidth,
        availableHeight / rotatedHeight,
      );

      wrapper.style.transform =
        `scale(${fitScale * getZoomLevel() / 100}) rotate(${totalRotation}deg)`;
    }

    wrapper.style.filter =
      `brightness(${getBrightness()}%) contrast(${getContrast()}%) grayscale(${getGrayscale()}%)`;
  }

  return {
    renderEmptyDropzone,
    renderDocumentPreview,
    applyVisualTransforms,
  };
}
