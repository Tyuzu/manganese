import { createButton, div, label, p, span, strong } from '../../components/ui/dom';
import { createPresetButton, createSliderControl } from '../shared';
import {
  OCR_LANGUAGES,
  type ExportFormat,
  type MergeQueueItem,
  type ScanPreset,
  type ScanTab,
  type ScannerPageItem,
} from './types';
import { createControlGroup, createSectionTitle } from './helpers';
import { applyPdfToolPanel } from './panels';
import {
  createMergeQueueEntry,
  createPageThumbnailItem,
  createSummaryPanel,
} from './ui';

export interface PdfInspectorDependencies {
  toolContainer: HTMLElement;
  mergeFileInput: HTMLInputElement;
  getActiveTab: () => ScanTab;
  getPages: () => ScannerPageItem[];
  getSelectedPageIndex: () => number;
  getUploadedFileName: () => string | null;
  getBrightness: () => number;
  setBrightness: (value: number) => void;
  getContrast: () => number;
  setContrast: (value: number) => void;
  getGrayscale: () => number;
  setGrayscale: (value: number) => void;
  getScanPreset: () => ScanPreset;
  setScanPreset: (value: ScanPreset) => void;
  getOcrLanguage: () => string;
  setOcrLanguage: (value: string) => void;
  getExtractedText: () => string;
  setExtractedText: (value: string) => void;
  getOcrEnabled: () => boolean;
  setOcrEnabled: (value: boolean) => void;
  getDeskewAngle: () => number;
  setDeskewAngle: (value: number) => void;
  getMergeQueue: () => MergeQueueItem[];
  removeMergeQueueItem: (id: string) => void;
  pageOperations: {
    selectPage: (index: number) => void;
    movePage: (index: number, direction: -1 | 1) => void;
    deletePage: (index: number) => void;
    insertBlankPage: () => void;
    duplicatePage: () => void;
    rotateActivePage: () => void;
  };
  applyVisualTransforms: () => void;
  applyScanPreset: (preset: ScanPreset) => void;
  runOCR: () => void;
  mergeDocuments: () => Promise<void>;
  triggerExport: (format: ExportFormat) => void;
  getActivePage: () => ScannerPageItem | null;
  showToast: (message: string, variant?: 'success') => void;
}

export function createPdfInspector(dependencies: PdfInspectorDependencies) {
  const {
    toolContainer,
    mergeFileInput,
    getActiveTab,
    getPages,
    getSelectedPageIndex,
    getUploadedFileName,
    getBrightness,
    setBrightness,
    getContrast,
    setContrast,
    getGrayscale,
    setGrayscale,
    getScanPreset,
    setScanPreset,
    getOcrLanguage,
    setOcrLanguage,
    getExtractedText,
    setExtractedText,
    getOcrEnabled,
    setOcrEnabled,
    getDeskewAngle,
    setDeskewAngle,
    getMergeQueue,
    removeMergeQueueItem,
    pageOperations,
    applyVisualTransforms,
    applyScanPreset,
    runOCR,
    mergeDocuments,
    triggerExport,
    getActivePage,
    showToast,
  } = dependencies;

  function renderPagesControls() {
    const pages = getPages();
    const pageList = div(
      { className: 'pdf-page-list' },
      ...pages.map((page, index) =>
        createPageThumbnailItem({
          pageItem: page,
          index,
          selectedPageIndex: getSelectedPageIndex(),
          pages,
          onSelect: pageOperations.selectPage,
          onMove: pageOperations.movePage,
          onDelete: pageOperations.deletePage,
        }),
      ),
    );

    toolContainer.append(
      createSectionTitle('Document pages', `${pages.length} pages in workspace`),
      pageList,
      div(
        { className: 'pdf-page-actions' },
        createButton(
          'secondary',
          {
            type: 'button',
            className: 'pdf-button pdf-button-secondary',
            onclick: pageOperations.insertBlankPage,
          },
          '+ Blank page',
        ),
        createButton(
          'secondary',
          {
            type: 'button',
            className: 'pdf-button pdf-button-secondary',
            onclick: pageOperations.duplicatePage,
          },
          'Duplicate',
        ),
      ),
    );
  }

  function renderEnhanceControls() {
    toolContainer.append(
      createSectionTitle(
        'Image enhancement',
        'Adjust the appearance of the document preview',
      ),
      createControlGroup(
        p({ className: 'pdf-control-label' }, 'Filter presets'),
        div(
          { className: 'pdf-preset-grid' },
          createPresetButton('Original', () => applyScanPreset('original'), getScanPreset() === 'original'),
          createPresetButton('Magic color', () => applyScanPreset('magic'), getScanPreset() === 'magic'),
          createPresetButton('Black & white', () => applyScanPreset('bw'), getScanPreset() === 'bw'),
        ),
      ),
      createSliderControl('Brightness', getBrightness(), 50, 160, '%', (value) => {
        setBrightness(value);
        setScanPreset('original');
        applyVisualTransforms();
      }),
      createSliderControl('Contrast', getContrast(), 50, 200, '%', (value) => {
        setContrast(value);
        setScanPreset('original');
        applyVisualTransforms();
      }),
      createSliderControl('Grayscale', getGrayscale(), 0, 100, '%', (value) => {
        setGrayscale(value);
        setScanPreset('original');
        applyVisualTransforms();
      }),
    );
  }

  function renderOCRControls() {
    const languageSelect = document.createElement('select');
    languageSelect.className = 'pdf-select';
    languageSelect.setAttribute('aria-label', 'OCR language');

    OCR_LANGUAGES.forEach((language) => {
      const option = document.createElement('option');
      option.value = language.value;
      option.textContent = language.label;
      option.selected = language.value === getOcrLanguage();
      languageSelect.append(option);
    });
    languageSelect.addEventListener('change', () => {
      setOcrLanguage(languageSelect.value);
      showToast(`Language set to ${languageSelect.value.toUpperCase()}`);
    });

    const textArea = document.createElement('textarea');
    textArea.className = 'pdf-textarea';
    textArea.value = getExtractedText();
    textArea.placeholder = 'Extracted text will appear here...';
    textArea.setAttribute('aria-label', 'Extracted OCR text');
    textArea.addEventListener('input', () => setExtractedText(textArea.value));

    toolContainer.append(
      createSectionTitle('Text recognition', 'Manage the searchable text layer'),
      createButton(
        'primary',
        {
          type: 'button',
          className: 'pdf-button pdf-button-primary pdf-full-width',
          onclick: runOCR,
        },
        'Run OCR',
      ),
      createControlGroup(p({ className: 'pdf-control-label' }, 'Recognition language'), languageSelect),
      createControlGroup(p({ className: 'pdf-control-label' }, 'Extracted text'), textArea),
      div(
        { className: 'pdf-button-grid' },
        createButton(
          'secondary',
          {
            type: 'button',
            className: 'pdf-button pdf-button-secondary',
            onclick: async () => {
              try {
                await navigator.clipboard.writeText(getExtractedText());
                showToast('Text copied', 'success');
              } catch {
                showToast('Clipboard access unavailable');
              }
            },
          },
          'Copy text',
        ),
        createButton(
          'primary',
          {
            type: 'button',
            className: 'pdf-button pdf-button-primary',
            onclick: () => {
              setOcrEnabled(true);
              showToast('Text layer enabled', 'success');
              renderToolControls();
            },
          },
          'Enable layer',
        ),
      ),
    );
  }

  function renderDeskewControls() {
    toolContainer.append(
      createSectionTitle('Page alignment', 'Adjust rotation and correct tilted scans'),
      createSliderControl('Fine rotation', getDeskewAngle(), -15, 15, '°', (value) => {
        setDeskewAngle(value);
        applyVisualTransforms();
      }),
      createControlGroup(
        p({ className: 'pdf-control-label' }, 'Quick adjustments'),
        div(
          { className: 'pdf-preset-grid' },
          createPresetButton('Reset angle', () => {
            setDeskewAngle(0);
            applyVisualTransforms();
            renderToolControls();
          }),
          createPresetButton('Rotate 90°', pageOperations.rotateActivePage),
        ),
      ),
    );
  }

  function renderMergeControls() {
    const queue = getMergeQueue();
    const queueList = div({ className: 'pdf-merge-list' });

    if (queue.length === 0) {
      queueList.append(p({ className: 'pdf-empty-message' }, 'No additional documents queued'));
    } else {
      queue.forEach((item, index) => {
        queueList.append(createMergeQueueEntry({
          item,
          index,
          onRemove: (itemId) => {
            removeMergeQueueItem(itemId);
            renderToolControls();
          },
        }));
      });
    }

    toolContainer.append(
      createSectionTitle('Merge documents', 'Arrange additional documents for processing'),
      queueList,
      label({ className: 'pdf-merge-upload' }, '+ Add PDFs or scans', mergeFileInput),
      createButton(
        'primary',
        {
          type: 'button',
          className: 'pdf-button pdf-button-primary pdf-full-width',
          disabled: queue.length === 0,
          onclick: () => void mergeDocuments(),
        },
        `Add ${queue.length} file(s) to workspace`,
      ),
      p({ className: 'pdf-helper-text' }, 'Queued files will be fully merged into the working document.'),
    );
  }

  function renderExportControls() {
    const pages = getPages();
    toolContainer.append(
      createSectionTitle('Export document', 'Choose an output format'),
      div(
        { className: 'pdf-export-grid' },
        createPresetButton('Searchable PDF', () => triggerExport('pdf')),
        createPresetButton('JPG image', () => triggerExport('jpg')),
        createPresetButton('Text file', () => triggerExport('txt')),
      ),
      createControlGroup(
        p({ className: 'pdf-control-label' }, 'Export summary'),
        div(
          { className: 'pdf-export-summary' },
          span({}, 'Document'),
          strong({}, getUploadedFileName() || 'No document'),
          span({}, 'Pages'),
          strong({}, `${pages.length}`),
          span({}, 'OCR'),
          strong({}, getOcrEnabled() ? 'Enabled' : 'Disabled'),
        ),
      ),
    );
  }

  function renderSummary() {
    const page = getActivePage();
    toolContainer.append(createSummaryPanel({
      uploadedFileName: getUploadedFileName(),
      pages: getPages(),
      rotation: (page?.rotation ?? 0) + getDeskewAngle(),
      ocrEnabled: getOcrEnabled(),
    }));
  }

  function renderToolControls() {
    applyPdfToolPanel({
      toolContainer,
      activeTab: getActiveTab(),
      renderPagesControls,
      renderEnhanceControls,
      renderOCRControls,
      renderDeskewControls,
      renderMergeControls,
      renderExportControls,
      renderSummary,
    });
  }

  return { renderToolControls };
}
