import '../../css/pdf.css';
import {
  div,
  input,
  p,
  span,
} from '../components/ui/dom';

import {
  createEditorFooter,
  createEditorShell,
  createEditorTabNav,
} from './shared';
import {
  TABS,
  type ExportFormat,
  type MergeQueueItem,
  type ScanPreset,
  type ScanTab,
  type ScannerPageItem,
} from './pdf/types';
import { createPdfExporter } from './pdf/export';
import { notifyError, notifySuccess } from '../errorHandling';
import { globalToast } from '../components/ui/notifications';
import {
  createPdfQuickActions,
  createPdfStageHud,
} from './pdf/controls';
import { createId, getFileType } from './pdf/utils';
import { createPdfPreview } from './pdf/preview';
import { createPdfPageOperations } from './pdf/page-operations';
import { createPdfInspector } from './pdf/inspector';
import { createPdfAdjustmentActions } from './pdf/adjustments';
import {
  createPdfMergeAction,
  createPdfDocumentLoader,
} from './pdf/document';
import { createPdfWorkspaceSession } from './pdf/workspace-session';
import { consumePendingMediaUpload } from './upload-handoff';
import type { SavedPdfWorkspace } from './pdf/storage';

export async function createPdfScannerPage(): Promise<HTMLElement> {
  let activeTab: ScanTab = 'pages';

  let uploadedFile: File | null = null;
  let uploadedFileName: string | null = null;
  let uploadedFileUrl: string | null = null;
  let uploadedFileType: 'pdf' | 'image' | null = null;
  let pdfDocProxy: any = null;

  let pages: ScannerPageItem[] = [];
  let selectedPageIndex = 0;

  let brightness = 100;
  let contrast = 100;
  let grayscale = 0;
  let scanPreset: ScanPreset = 'original';

  let deskewAngle = 0;
  let zoomLevel = 100;

  let ocrEnabled = true;
  let ocrLanguage = 'eng';
  let extractedText =
    'Upload a document or click "Run OCR" to extract searchable text...';

  let mergeQueue: MergeQueueItem[] = [];
  let destroyed = false;

  // --------------------------------------------------
  // Utilities
  // --------------------------------------------------

  function showToast(
    message: string,
    variant: 'info' | 'success' | 'error' = 'info',
  ) {
    if (destroyed) return;
    if (variant === 'success') notifySuccess(message);
    else if (variant === 'error') notifyError(new Error(message), message);
    else globalToast.show({ message, variant: 'info' });
  }

  function getActivePage() {
    return pages[selectedPageIndex] ?? null;
  }

  function getBaseName() {
    return (uploadedFileName || 'scanned-document').replace(/\.[^/.]+$/, '');
  }

  const pdfExporter = createPdfExporter({
    getBaseName,
    getUploadedFile: () => uploadedFile,
    getUploadedFileType: () => uploadedFileType,
    getPages: () => pages,
    getOcrEnabled: () => ocrEnabled,
    getOcrLanguage: () => ocrLanguage,
    getDeskewAngle: () => deskewAngle,
    getBrightness: () => brightness,
    getContrast: () => contrast,
    getGrayscale: () => grayscale,
    getExtractedText: () => extractedText,
    showToast,
  });

  const triggerExport = (format: ExportFormat) =>
    pdfExporter.triggerExport(format);

  // --------------------------------------------------
  // Notifications
  // --------------------------------------------------

  const toastContainer = div({
    className: 'pdf-toast-container',
  });

  // --------------------------------------------------
  // File inputs
  // --------------------------------------------------

  const fileInput = input({
    type: 'file',
    accept: '.pdf,image/png,image/jpeg,image/webp',
    className: 'pdf-main-file-input',
    onchange: (event: Event) => {
      const target = event.target as HTMLInputElement;
      const file = target.files?.[0];

      if (file) {
        void loadDocumentFile(file);
      }

      target.value = '';
    },
  });

  const mergeFileInput = input({
    type: 'file',
    accept: '.pdf,image/png,image/jpeg,image/webp',
    multiple: true,
    className: 'pdf-hidden-input',
    onchange: (event: Event) => {
      const target = event.target as HTMLInputElement;

      if (!target.files?.length) {
        return;
      }

      const files = Array.from(target.files);

      files.forEach((file) => {
        mergeQueue.push({
          id: createId('merge'),
          name: file.name,
          sizeMB: (file.size / 1024 / 1024).toFixed(2),
          estimatedPages: getFileType(file) === 'pdf' ? 2 : 1,
          file,
        });
      });

      showToast(`${files.length} file(s) added to queue`, 'success');

      renderToolControls();
      target.value = '';
    },
  });

  // --------------------------------------------------
  // Quick actions
  // --------------------------------------------------

  const pageCounter = span(
    { className: 'pdf-page-counter' },
    'Page 1 / 1',
  );

  const documentName = span(
    { className: 'pdf-document-name' },
    'No document loaded',
  );

  const quickActions = createPdfQuickActions({
    pageCounter,
    documentName,
    onUpload: () => fileInput.click(),
    onExport: () => triggerExport('pdf'),
  });

  // --------------------------------------------------
  // Navigation
  // --------------------------------------------------

  const sidePanelNav = createEditorTabNav(
    TABS,
    activeTab,
    (tabId) => switchTab(tabId),
    {
      activeClassName: 'pdf-tab-active',
      inactiveClassName: 'pdf-tab-inactive',
      containerClassName: 'pdf-tablist',
    },
  );

  // --------------------------------------------------
  // Inspector
  // --------------------------------------------------

  const toolContainer = div({
    className: 'pdf-tool-container',
  });

  const sidePanel = div(
    { className: 'pdf-inspector' },
    div(
      { className: 'pdf-inspector-heading' },
      p({ className: 'pdf-inspector-title' }, 'Document settings'),
      span({ className: 'pdf-inspector-subtitle' }, 'Editing tools'),
    ),
    toolContainer,
  );

  // --------------------------------------------------
  // Document preview
  // --------------------------------------------------

  const previewContainer = div({
    className: 'pdf-preview-container',
  });

  let previewController: ReturnType<typeof createPdfPreview>;

  function renderEmptyDropzone() {
    previewController.renderEmptyDropzone();
  }

  function renderDocumentPreview() {
    return previewController.renderDocumentPreview();
  }

  function applyVisualTransforms() {
    previewController.applyVisualTransforms();
  }

  const pageOperations = createPdfPageOperations({
    getPages: () => pages,
    getSelectedPageIndex: () => selectedPageIndex,
    setSelectedPageIndex: (index) => { selectedPageIndex = index; },
    getActivePage,
    refresh: () => {
      void renderDocumentPreview();
      renderToolControls();
    },
    showToast,
  });

  // --------------------------------------------------
  // Viewport controls
  // --------------------------------------------------

  const { root: stageHud, zoomLabel } = createPdfStageHud({
    onZoomOut: () => {
      zoomLevel = Math.max(50, zoomLevel - 15);
      applyVisualTransforms();
    },
    onZoomIn: () => {
      zoomLevel = Math.min(220, zoomLevel + 15);
      applyVisualTransforms();
    },
    onDeskewLeft: () => {
      deskewAngle = Math.max(-15, deskewAngle - 1);
      applyVisualTransforms();

      if (activeTab === 'deskew') {
        renderToolControls();
      }
    },
    onDeskewRight: () => {
      deskewAngle = Math.min(15, deskewAngle + 1);
      applyVisualTransforms();

      if (activeTab === 'deskew') {
        renderToolControls();
      }
    },
    onRotate90: pageOperations.rotateActivePage,
  });

  previewController = createPdfPreview({
    previewContainer,
    pageCounter,
    documentName,
    zoomLabel,
    onUpload: () => fileInput.click(),
    getUploadedFileUrl: () => uploadedFileUrl,
    getUploadedFileName: () => uploadedFileName,
    getUploadedFileType: () => uploadedFileType,
    getPdfDocument: () => pdfDocProxy,
    getPages: () => pages,
    getActivePage,
    getSelectedPageIndex: () => selectedPageIndex,
    getZoomLevel: () => zoomLevel,
    getDeskewAngle: () => deskewAngle,
    getBrightness: () => brightness,
    getContrast: () => contrast,
    getGrayscale: () => grayscale,
    showToast: (message) => showToast(message),
  });
  window.addEventListener('resize', applyVisualTransforms);

  // --------------------------------------------------
  // Stage & Shell Setup
  // --------------------------------------------------

  const stage = div(
    { className: 'pdf-stage' },
    div(
      { className: 'pdf-stage-header' },
      quickActions,
    ),
    previewContainer,
    stageHud,
  );

  const workspace = div(
    { className: 'pdf-workspace' },
    stage,
    sidePanel,
  );

  const modalFooter = createEditorFooter(
    resetEditor,
    saveWorkspaceLocally,
  );

  const {
    root,
    modal,
    fullscreenButton,
  } = createEditorShell({
    title: 'PDF Editor',
    nav: sidePanelNav,
    workspace,
    footer: modalFooter,
    onReset: resetEditor,
    onToggleFullscreen: toggleEditorFullscreen,
    modalClassName: 'editor-surface pdf-editor-surface',
  });

  root.classList.add('pdf-editor-root');
  root.append(fileInput);

  function syncPdfTabPlacement() {
    const shell = modal.querySelector('.editor-shell-wrapper');

    if (window.matchMedia('(max-width: 768px)').matches) {
      stage.append(sidePanelNav);
    } else if (shell) {
      shell.insertBefore(sidePanelNav, workspace);
    }
  }

  window.addEventListener('resize', syncPdfTabPlacement);
  syncPdfTabPlacement();

  // --------------------------------------------------
  // Fullscreen
  // --------------------------------------------------

  function updateFullscreenButton() {
    if (!fullscreenButton) {
      return;
    }

    fullscreenButton.textContent =
      document.fullscreenElement === modal ? '⤡' : '⤢';
  }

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

  document.addEventListener('fullscreenchange', updateFullscreenButton);

  // --------------------------------------------------
  // Drag and drop
  // --------------------------------------------------

  previewContainer.addEventListener('dragover', (event) => {
    event.preventDefault();
    previewContainer.classList.add('is-dragging');
  });

  previewContainer.addEventListener('dragleave', (event) => {
    event.preventDefault();
    previewContainer.classList.remove('is-dragging');
  });

  previewContainer.addEventListener('drop', (event) => {
    event.preventDefault();
    previewContainer.classList.remove('is-dragging');

    const file = event.dataTransfer?.files[0];

    if (file) {
      void loadDocumentFile(file);
    }
  });

  // --------------------------------------------------
  // File loading with PDF.js parsing
  // --------------------------------------------------

  const documentLoader = createPdfDocumentLoader({
    getUploadedFileUrl: () => uploadedFileUrl,
    setUploadedFile: (file) => { uploadedFile = file; },
    setUploadedFileName: (name) => { uploadedFileName = name; },
    setUploadedFileUrl: (url) => { uploadedFileUrl = url; },
    setUploadedFileType: (type) => { uploadedFileType = type; },
    setPdfDocument: (pdfDocument) => { pdfDocProxy = pdfDocument; },
    setPages: (nextPages) => { pages = nextPages; },
    setSelectedPageIndex: (index) => { selectedPageIndex = index; },
    setBrightness: (value) => { brightness = value; },
    setContrast: (value) => { contrast = value; },
    setGrayscale: (value) => { grayscale = value; },
    setDeskewAngle: (value) => { deskewAngle = value; },
    setZoomLevel: (value) => { zoomLevel = value; },
    setScanPreset: (value) => { scanPreset = value; },
    setExtractedText: (value) => { extractedText = value; },
    getOcrLanguage: () => ocrLanguage,
    isDestroyed: () => destroyed,
    refresh: async () => {
      await renderDocumentPreview();
      renderToolControls();
    },
    showToast,
  });

  function loadDocumentFile(file: File) {
    return documentLoader.loadDocumentFile(file);
  }

  const mergeAction = createPdfMergeAction({
    getQueue: () => mergeQueue,
    setQueue: (queue) => { mergeQueue = queue; },
    getUploadedFile: () => uploadedFile,
    getUploadedFileName: () => uploadedFileName,
    getUploadedFileUrl: () => uploadedFileUrl,
    setUploadedFile: (file) => { uploadedFile = file; },
    setUploadedFileName: (name) => { uploadedFileName = name; },
    setUploadedFileUrl: (url) => { uploadedFileUrl = url; },
    setUploadedFileType: (type) => { uploadedFileType = type; },
    setPdfDocument: (pdfDocument) => { pdfDocProxy = pdfDocument; },
    getPages: () => pages,
    setPages: (nextPages) => { pages = nextPages; },
    setSelectedPageIndex: (index) => { selectedPageIndex = index; },
    isDestroyed: () => destroyed,
    refresh: async () => {
      await renderDocumentPreview();
      renderToolControls();
    },
    showToast,
  });

  // --------------------------------------------------
  // Inspector rendering
  // --------------------------------------------------

  const adjustmentActions = createPdfAdjustmentActions({
    getPages: () => pages,
    setPages: (nextPages) => { pages = nextPages; },
    setBrightness: (value) => { brightness = value; },
    setContrast: (value) => { contrast = value; },
    setGrayscale: (value) => { grayscale = value; },
    setScanPreset: (value) => { scanPreset = value; },
    setDeskewAngle: (value) => { deskewAngle = value; },
    setZoomLevel: (value) => { zoomLevel = value; },
    applyVisualTransforms,
    renderToolControls,
    showToast,
  });

  const inspector = createPdfInspector({
    toolContainer,
    mergeFileInput,
    getActiveTab: () => activeTab,
    getPages: () => pages,
    getSelectedPageIndex: () => selectedPageIndex,
    getUploadedFileName: () => uploadedFileName,
    getBrightness: () => brightness,
    setBrightness: (value) => { brightness = value; },
    getContrast: () => contrast,
    setContrast: (value) => { contrast = value; },
    getGrayscale: () => grayscale,
    setGrayscale: (value) => { grayscale = value; },
    getScanPreset: () => scanPreset,
    setScanPreset: (value) => { scanPreset = value; },
    getOcrLanguage: () => ocrLanguage,
    setOcrLanguage: (value) => { ocrLanguage = value; },
    getExtractedText: () => extractedText,
    setExtractedText: (value) => { extractedText = value; },
    getOcrEnabled: () => ocrEnabled,
    setOcrEnabled: (value) => { ocrEnabled = value; },
    getDeskewAngle: () => deskewAngle,
    setDeskewAngle: (value) => { deskewAngle = value; },
    getMergeQueue: () => mergeQueue,
    removeMergeQueueItem: (id) => {
      mergeQueue = mergeQueue.filter((item) => item.id !== id);
    },
    pageOperations,
    applyVisualTransforms,
    applyScanPreset,
    runOCR,
    mergeDocuments,
    triggerExport,
    getActivePage,
    showToast,
  });

  function renderToolControls() {
    inspector.renderToolControls();
  }

  // --------------------------------------------------
  // Enhancements & Transformations
  // --------------------------------------------------

  function applyScanPreset(preset: ScanPreset) {
    adjustmentActions.applyScanPreset(preset);
  }

  function runOCR() {
    if (!uploadedFile) {
      showToast('Upload a document first');
      return;
    }

    ocrEnabled = true;
    switchTab('ocr');
    showToast('OCR layer active. Text extraction initialized.', 'success');
  }

  // --------------------------------------------------
  // True PDF Merging using `pdf-lib`
  // --------------------------------------------------

  function mergeDocuments() {
    return mergeAction.mergeDocuments();
  }

  // --------------------------------------------------
  // Tab navigation
  // --------------------------------------------------

  function switchTab(tab: ScanTab) {
    activeTab = tab;

    sidePanelNav.querySelectorAll('button').forEach((element, index) => {
      const buttonElement = element as HTMLButtonElement;
      const selected = TABS[index]?.id === tab;

      buttonElement.classList.toggle('pdf-tab-active', selected);
      buttonElement.classList.toggle('pdf-tab-inactive', !selected);
      buttonElement.setAttribute('aria-selected', String(selected));
    });

    renderToolControls();
  }

  // --------------------------------------------------
  // Reset
  // --------------------------------------------------

  function resetEditor() {
    adjustmentActions.resetEditor();
  }

  let workspaceSession: ReturnType<typeof createPdfWorkspaceSession>;

  function saveWorkspaceLocally() {
    return workspaceSession.saveWorkspaceLocally();
  }

  function restoreSavedWorkspace() {
    return workspaceSession.restoreSavedWorkspace();
  }

  workspaceSession = createPdfWorkspaceSession({
    buildSnapshot: (): SavedPdfWorkspace | null => {
      if (!uploadedFile || !uploadedFileType || !uploadedFileName) return null;
      return {
        sourceFile: uploadedFile,
        fileName: uploadedFileName,
        fileType: uploadedFileType,
        sourceMimeType: uploadedFile.type,
        pages: pages.map((page) => ({ ...page })),
        selectedPageIndex,
        brightness,
        contrast,
        grayscale,
        scanPreset,
        deskewAngle,
        zoomLevel,
        ocrEnabled,
        ocrLanguage,
        extractedText,
        savedAt: Date.now(),
      };
    },
    isDestroyed: () => destroyed,
    hasUploadedFile: () => Boolean(uploadedFile),
    loadDocumentFile,
    getUploadedFile: () => uploadedFile,
    applySnapshot: (saved) => {
      pages = saved.pages.map((page) => ({ ...page }));
      selectedPageIndex = Math.min(
        Math.max(0, saved.selectedPageIndex),
        Math.max(0, pages.length - 1),
      );
      brightness = saved.brightness;
      contrast = saved.contrast;
      grayscale = saved.grayscale;
      scanPreset = saved.scanPreset;
      deskewAngle = saved.deskewAngle;
      zoomLevel = saved.zoomLevel;
      ocrEnabled = saved.ocrEnabled;
      ocrLanguage = saved.ocrLanguage;
      extractedText = saved.extractedText;
    },
    refresh: async () => {
      await renderDocumentPreview();
      renderToolControls();
    },
    showToast,
  });

  // --------------------------------------------------
  // Cleanup
  // --------------------------------------------------

  function cleanup() {
    if (destroyed) {
      return;
    }

    destroyed = true;

    document.removeEventListener(
      'fullscreenchange',
      updateFullscreenButton,
    );
    window.removeEventListener('resize', syncPdfTabPlacement);
    window.removeEventListener('resize', applyVisualTransforms);

    if (uploadedFileUrl) {
      URL.revokeObjectURL(uploadedFileUrl);
      uploadedFileUrl = null;
    }

    previewContainer.replaceChildren();
    toastContainer.replaceChildren();
  }

  root.addEventListener('remove', cleanup, { once: true });

  // --------------------------------------------------
  // Initial render
  // --------------------------------------------------

  renderEmptyDropzone();
  renderToolControls();
  updateFullscreenButton();

  const pendingUpload = consumePendingMediaUpload('/pdf');
  if (pendingUpload) {
    void loadDocumentFile(pendingUpload.file);
  } else {
    void restoreSavedWorkspace();
  }

  return root;
}