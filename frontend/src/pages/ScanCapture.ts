import '../../css/scan.css';
import {
  div,
  input,
  span,
} from '../components/ui/dom';
import {
  createEditorFooter,
  createEditorShell,
  createEditorTabNav,
} from './shared';
import { createScanCameraController } from './scan/camera';
import { createScanCropper } from './scan/crop';
import { createScanExporter } from './scan/export';
import { createScanSignatureModal } from './scan/signature';
import { createScanTabBuilder } from './scan/tabs';
import type { ScanMode } from './scan/controls';
import { loadSessionFromIdb, saveSessionToIdb } from './scan/storage';
import {
  TABS,
  type DocumentPreset,
  type ExportFormat,
  type ScanTab,
  type ScannedPage,
} from './scan/types';
import { clamp } from './scan/utils';
import { createScanPageManager } from './scan/pages';
import { createScanPreview } from './scan/preview';
import { createScanOcrController } from './scan/ocr';
import { createScanUploadController } from './scan/upload';
import { createScanCameraActions } from './scan/camera-actions';
import { createScanPageAdjustments } from './scan/page-adjustments';
import { createScanUiHelpers } from './scan/ui';
import { consumePendingMediaUpload } from './upload-handoff';

export async function createScanPage(): Promise<HTMLElement> {
  // State

  let currentMode: ScanMode = 'pdf';
  let docPreset: DocumentPreset = 'pdf';
  let activeTab: ScanTab = 'mode';

  let pages: ScannedPage[] = [];
  let activePageIndex = -1;
  let scanName = `Scan_${new Date().toISOString().slice(0, 10)}`;
  let exportFormat: ExportFormat = 'pdf';
  let exportQuality = 0.92;

  let flashEnabled = false;
  let isCameraActive = false;
  let isOcrProcessing = false;
  let isExporting = false;

  let activeCornerIndex: number | null = null;
  let persistTimer: ReturnType<typeof setTimeout> | undefined;
  let destroyed = false;
  let ocrController!: ReturnType<typeof createScanOcrController>;

  let controller!: ReturnType<typeof createScanCameraController>;
  let cameraActions!: ReturnType<typeof createScanCameraActions>;
  let pageAdjustments!: ReturnType<typeof createScanPageAdjustments>;

  const savedSession = await loadSessionFromIdb();

  if (savedSession?.pages?.length) {
    pages = savedSession.pages;
    activePageIndex = clamp(
      savedSession.activePageIndex,
      0,
      pages.length - 1
    );
  }

  const getActivePage = (): ScannedPage | null => {
    if (activePageIndex < 0 || activePageIndex >= pages.length) {
      return null;
    }

    return pages[activePageIndex];
  };

  const persistState = () => {
    if (persistTimer) {
      clearTimeout(persistTimer);
    }

    persistTimer = setTimeout(() => {
      void saveSessionToIdb({
        pages,
        activePageIndex,
      });
    }, 250);
  };

  const {
    textElement,
    makeButton,
    makeSectionTitle,
    makePresetButton,
    makeSlider,
    makeStatusCard,
  } = createScanUiHelpers();

  // Main layout

  const root = div({ className: 'scan-root' });

  const statusMessage = span(
    { className: 'scan-status-message' },
    pages.length ? 'Session restored' : 'Waiting for upload'
  );

  const modeStatus = span(
    { className: 'scan-status-mode' },
    'PDF Document'
  );

  const pageCount = span(
    { className: 'scan-status-count' },
    String(pages.length)
  );

  const statusBox = div(
    { className: 'scan-status-card' },
    makeStatusCard('Mode', ''),
    makeStatusCard('Status', ''),
    makeStatusCard('Pages', '')
  );

  const statusItems = statusBox.querySelectorAll('.scan-info-value');

  statusItems[0].replaceWith(modeStatus);
  statusItems[1].replaceWith(statusMessage);
  statusItems[2].replaceWith(pageCount);

  const setStatus = (message: string) => {
    statusMessage.textContent = message;
  };

  const updatePageCounter = () => {
    pageCount.textContent = pages.length
      ? `${activePageIndex + 1} / ${pages.length}`
      : '0';

    const reelCount = root.querySelector('.scan-reel-count');

    if (reelCount) {
      reelCount.textContent = String(pages.length);
    }
  };

  // Upload

  const fileInput = input({
    type: 'file',
    accept: 'image/*,.pdf',
    multiple: true,
    className: 'scan-file-input',
    onchange: (event: Event) => {
      const target = event.target as HTMLInputElement;

      processFiles(target.files);
      target.value = '';
    },
  });

  let uploadController: ReturnType<typeof createScanUploadController>;

  function addPageFromDataUrl(dataUrl: string, name?: string) {
    uploadController.addPageFromDataUrl(dataUrl, name);
  }

  function processFiles(fileList: FileList | File[] | null) {
    uploadController.processFiles(fileList);
  }

  // Page reel

  const pageReelContainer = div({
    className: 'scan-page-reel',
  });

  const leftSidebar = div(
    { className: 'scan-sidebar scan-sidebar-pages' },

    div(
      { className: 'scan-panel-heading' },
      span({}, 'Pages'),
      span(
        { className: 'scan-reel-count' },
        String(pages.length)
      )
    ),

    pageReelContainer
  );

  let pageManager!: ReturnType<typeof createScanPageManager>;

  function renderPageReel() {
    pageManager.renderPageReel();
  }

  // Preview

  const previewFrame = div({
    className: 'scan-preview-frame',
  });

  const stage = div(
    { className: 'scan-stage' },
    previewFrame
  );

  let previewController: ReturnType<typeof createScanPreview>;

  function computeCssFilter(page: ScannedPage): string {
    return previewController.computeCssFilter(page);
  }

  function renderStagePreview() {
    previewController.renderStagePreview();
  }

  const scanCropper = createScanCropper({
    getActivePage,
    renderStagePreview,
    renderAll,
    persistState,
    switchTab,
    setStatus,
    getActiveCornerIndex: () => activeCornerIndex,
    setActiveCornerIndex: (index) => {
      activeCornerIndex = index;
    },
  });

  const renderCropOverlay = (
    wrapper: HTMLElement,
    image: HTMLImageElement,
    page: ScannedPage
  ) => scanCropper.renderCropOverlay(wrapper, image, page);

  previewController = createScanPreview({
    previewFrame,
    getActivePage,
    getActiveTab: () => activeTab,
    getCameraActive: () => isCameraActive,
    makeButton,
    onChooseFiles: () => fileInput.click(),
    renderCropOverlay,
  });

  // Camera HUD

  const cameraToggleButton = makeButton(
    'Open camera',
    'scan-button scan-button-muted',
    () => void openCamera()
  );

  const captureButton = makeButton(
    'Capture',
    'scan-button scan-button-primary',
    () => capturePhoto()
  );

  const flashButton = makeButton(
    'Flash off',
    'scan-button scan-button-muted',
    () => toggleFlash()
  );

  const stageHud = div(
    { className: 'scan-camera-toolbar' },
    cameraToggleButton,
    captureButton,
    flashButton
  );

  stage.append(stageHud);

  function openCamera() {
    return cameraActions.openCamera();
  }

  function capturePhoto() {
    cameraActions.capturePhoto();
  }

  function toggleFlash() {
    cameraActions.toggleFlash();
  }

  controller = createScanCameraController({
    previewFrame,
    getMode: () => currentMode,
    setStatus,
  });

  cameraActions = createScanCameraActions({
    previewFrame,
    startCamera: () => controller.startCamera(),
    captureFromCamera: () => controller.capturePhoto(),
    getCameraActive: () => isCameraActive,
    setCameraActive: (active) => { isCameraActive = active; },
    addCapturedPage: addPageFromDataUrl,
    getNextPageNumber: () => pages.length + 1,
    flashButton,
    getFlashEnabled: () => flashEnabled,
    setFlashEnabled: (enabled) => { flashEnabled = enabled; },
    setStatus,
  });

  pageAdjustments = createScanPageAdjustments({
    getActivePage,
    renderStagePreview,
    renderAll,
    persistState,
    setStatus,
    flashButton,
    setFlashEnabled: (enabled) => { flashEnabled = enabled; },
  });

  const scanExporter = createScanExporter({
    getPages: () => pages,
    getCurrentMode: () => currentMode,
    getExportFormat: () => exportFormat,
    getExportQuality: () => exportQuality,
    getFilename: () => scanName,
    setStatus,
    renderToolControls,
    getDestroyed: () => destroyed,
    computeCssFilter,
    getIsExporting: () => isExporting,
    setIsExporting: (value: boolean) => {
      isExporting = value;
    },
  });

  function rotateActivePage(degrees: number) {
    pageAdjustments.rotateActivePage(degrees);
  }

  function flipActivePage() {
    pageAdjustments.flipActivePage();
  }

  // Inspector

  const toolContainer = div({
    className: 'scan-tool-content',
  });

  const sidePanelNav = createEditorTabNav(
    TABS,
    activeTab,
    (tabId) => switchTab(tabId),
    {
      activeClassName: 'scan-tab is-active',
      inactiveClassName: 'scan-tab',
      containerClassName: 'scan-tab-list',
    }
  );

  const rightInspector = div(
    { className: 'scan-sidebar scan-sidebar-inspector' },
    toolContainer
  );

  function renderToolControls() {
    const scanTabBuilder = createScanTabBuilder({
      activeTab,
      docPreset,
      exportFormat,
      exportQuality,
      isExporting,
      isOcrProcessing,
      pages,
      scanName,
      getActivePage,
      setStatus,
      makeButton,
      makePresetButton,
      makeSlider,
      makeSectionTitle,
      textElement,
      renderStagePreview,
      renderPageReel,
      persistState,
      onModeChange: (preset, mode, status) => {
        docPreset = preset;
        currentMode = mode;
        modeStatus.textContent = status;
        setStatus(`${status} active`);
        renderToolControls();
      },
      onFilterChange: (page, filterId, label) => {
        page.filter = filterId;
        renderStagePreview();
        renderToolControls();
        renderPageReel();
        persistState();
        setStatus(`Filter: ${label}`);
      },
      onBrightnessChange: (page, value) => {
        page.brightness = value;
        renderStagePreview();
        persistState();
      },
      onContrastChange: (page, value) => {
        page.contrast = value;
        renderStagePreview();
        persistState();
      },
      onWatermarkChange: (page, value) => {
        page.watermarkText = value;
        renderStagePreview();
        persistState();
      },
      onWatermarkOpacityChange: (page, value) => {
        page.watermarkOpacity = value;
        renderStagePreview();
        persistState();
      },
      onSignatureRemove: (page) => {
        page.signatureDataUrl = null;
        renderStagePreview();
        renderToolControls();
        persistState();
        setStatus('Signature removed');
      },
      onOpenSignaturePadModal: openSignaturePadModal,
      onApplyPerspectiveCrop: applyPerspectiveCrop,
      onRunTesseractOcr: runTesseractOcr,
      onExportFormatChange: (format) => {
        exportFormat = format;
        renderToolControls();
      },
      onExportQualityChange: (value) => {
        exportQuality = value;
      },
      onExportNameChange: (value) => {
        scanName = value;
      },
      onClearStack: () => {
        if (!confirm('Clear the entire document stack?')) {
          return;
        }

        pages = [];
        activePageIndex = -1;

        renderAll();
        persistState();
        setStatus('Document stack cleared');
      },
      onAddPagesClick: () => fileInput.click(),
      onCopyExtractedText: async (text) => {
        await navigator.clipboard.writeText(text);
        setStatus('Text copied');
      },
      onTriggerExport: triggerExport,
      onRotatePage: (degrees) => rotateActivePage(degrees),
      onFlipPage: flipActivePage,
    });

    toolContainer.innerHTML = '';
    scanTabBuilder.renderTab(toolContainer);

    toolContainer.append(
      div(
        { className: 'scan-inspector-footer' },

        makeSectionTitle('Session information'),

        statusBox,

        div(
          { className: 'scan-info-grid' },
          makeStatusCard('Engine', 'Tesseract.js'),
          makeStatusCard('Format', exportFormat.toUpperCase()),
          makeStatusCard('Pages', String(pages.length))
        )
      )
    );
  }

  // OCR

  function runTesseractOcr() {
    return ocrController.runOcr();
  }

  ocrController = createScanOcrController({
    getActivePage,
    getPages: () => pages,
    getDestroyed: () => destroyed,
    getIsProcessing: () => isOcrProcessing,
    setIsProcessing: (value) => { isOcrProcessing = value; },
    renderToolControls,
    persistState,
    setStatus,
  });

  const openSignaturePadModal = createScanSignatureModal({
    getPage: getActivePage,
    setStatus,
    renderStagePreview,
    renderToolControls,
    persistState,
    makeButton,
  });

  // Crop

  async function applyPerspectiveCrop() {
    await scanCropper.applyPerspectiveCrop();
  }

  pageManager = createScanPageManager({
    container: pageReelContainer,
    getPages: () => pages,
    getActivePageIndex: () => activePageIndex,
    setActivePageIndex: (index) => { activePageIndex = index; },
    setCameraActive: (active) => { isCameraActive = active; },
    makeButton,
    renderAll,
    updatePageCounter,
    persistState,
    setStatus,
  });

  // Rendering and export

  async function triggerExport() {
    await scanExporter.triggerExport();
  }

  // Tabs and reset

  function switchTab(tab: ScanTab) {
    activeTab = tab;

    sidePanelNav.querySelectorAll('button').forEach((buttonElement, index) => {
      const selected = TABS[index]?.id === tab;
      buttonElement.setAttribute('aria-selected', selected ? 'true' : 'false');
      buttonElement.classList.toggle(
        'is-active',
        selected
      );
    });

    renderToolControls();
    renderStagePreview();
  }

  function resetEditor() {
    pageAdjustments.resetEditor();
  }

  // Fullscreen

  const workspace = div(
    { className: 'scan-workspace' },
    leftSidebar,
    stage,
    rightInspector
  );

  const modalFooter = createEditorFooter(
    () => resetEditor(),
    () => void triggerExport()
  );

  const {
    root: editorRoot,
    modal,
    fullscreenButton,
  } = createEditorShell({
    title: 'Document Studio',
    nav: sidePanelNav,
    workspace,
    footer: modalFooter,
    onReset: resetEditor,
    onToggleFullscreen: () => toggleEditorFullscreen(),
    rootClassName: 'scan-editor-root',
    modalClassName: 'scan-editor-modal',
  });

  modal.querySelector('.editor-title-row')?.classList.add('scan-title-row');

  root.append(editorRoot);

  function syncScanTabPlacement() {
    const shell = modal.querySelector('.editor-shell-wrapper');

    if (window.matchMedia('(max-width: 768px)').matches) {
      stage.append(sidePanelNav);
    } else if (shell) {
      shell.insertBefore(sidePanelNav, workspace);
    }
  }

  window.addEventListener('resize', syncScanTabPlacement);
  syncScanTabPlacement();

  const updateFullscreenButton = () => {
    const isFullscreen = document.fullscreenElement === modal;
    fullscreenButton.textContent = isFullscreen ? '⤡' : '⤢';
    fullscreenButton.title = isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen';
    fullscreenButton.setAttribute('aria-label', fullscreenButton.title);
  };

  document.addEventListener('fullscreenchange', updateFullscreenButton);

  function toggleEditorFullscreen() {
    if (!document.fullscreenEnabled) {
      return;
    }

    if (document.fullscreenElement === modal) {
      void document.exitFullscreen();
    } else {
      void modal.requestFullscreen();
    }
  }

  // Drag and drop

  const onDragOver = (event: DragEvent) => {
    event.preventDefault();
    previewFrame.classList.add('is-dragging');
  };

  const onDragLeave = (event: DragEvent) => {
    if (!stage.contains(event.relatedTarget as Node)) {
      previewFrame.classList.remove('is-dragging');
    }
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();

    previewFrame.classList.remove('is-dragging');

    if (event.dataTransfer?.files) {
      processFiles(event.dataTransfer.files);
    }
  };

  stage.addEventListener('dragover', onDragOver);
  stage.addEventListener('dragleave', onDragLeave);
  stage.addEventListener('drop', onDrop);

  // Render

  function renderAll() {
    renderStagePreview();
    renderToolControls();
    renderPageReel();
    updatePageCounter();
  }

  uploadController = createScanUploadController({
    getPages: () => pages,
    setActivePageIndex: (index) => { activePageIndex = index; },
    setCameraActive: (active) => { isCameraActive = active; },
    isDestroyed: () => destroyed,
    renderAll,
    persistState,
    setStatus,
  });

  renderAll();

  // Cleanup when editor is removed

  const observer = new MutationObserver(() => {
    if (root.isConnected) {
      return;
    }

    destroyed = true;

    observer.disconnect();

    document.removeEventListener(
      'fullscreenchange',
      updateFullscreenButton
    );
    window.removeEventListener('resize', syncScanTabPlacement);

    stage.removeEventListener('dragover', onDragOver);
    stage.removeEventListener('dragleave', onDragLeave);
    stage.removeEventListener('drop', onDrop);

    if (persistTimer) {
      clearTimeout(persistTimer);
    }

    void saveSessionToIdb({
      pages,
      activePageIndex,
    });

    void ocrController.dispose();

    // FIX: Properly stop camera stream and release hardware tracks on unmount
    if (isCameraActive && controller) {
      controller.stopCamera();
      isCameraActive = false;
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });

  const pendingUpload = consumePendingMediaUpload('/scan');
  if (pendingUpload) {
    processFiles([pendingUpload.file]);
  }

  return root;
}