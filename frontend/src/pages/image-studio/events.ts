import type { EditorDocument, FilterState } from './types';
import type { CanvasInteractionState } from './canvas-interactions';
import { clamp } from './renderer-geometry';
import { activeMaskLayer, rebuildMaskComposite } from './masks';
import { applyCanvasTransform } from './presentation';

export interface ImageStudioEventContext {
  root: HTMLDivElement;
  filterControls: HTMLDivElement;
  emptyState: HTMLDivElement;
  canvas: HTMLCanvasElement;
  overlayCanvas: HTMLCanvasElement;
  canvasFrame: HTMLDivElement;
  canvasScroll: HTMLElement;
  fileInput: HTMLInputElement;
  projectInput: HTMLInputElement;
  savedProjects: HTMLSelectElement;
  interactionState: CanvasInteractionState;
  activeDocument: () => EditorDocument | null;
  selectedAdjustmentId: () => string | null;
  handleAction: (action: string, button?: HTMLButtonElement) => void;
  updateRevision: (doc: EditorDocument) => void;
  updateControls: () => void;
  setStatus: (message: string) => void;
  openImageFiles: (files: FileList | File[]) => Promise<void>;
  importProjectJson: (file: File) => Promise<void>;
  loadStoredProject: (id: string) => Promise<void>;
  saveProjectJson: (doc: EditorDocument) => Promise<void>;
  scheduleAutosave: () => void;
  refreshCropOverlay: () => void;
}

export function bindImageStudioEvents(context: ImageStudioEventContext) {
  const {
    root, filterControls, emptyState, canvas, overlayCanvas, canvasFrame, canvasScroll,
    fileInput, projectInput, savedProjects, interactionState, activeDocument,
    selectedAdjustmentId, handleAction, updateRevision, updateControls, setStatus,
    openImageFiles, importProjectJson, loadStoredProject, saveProjectJson,
    scheduleAutosave, refreshCropOverlay,
  } = context;

  const query = <T extends HTMLElement>(selector: string): T => {
    const element = root.querySelector<T>(selector);
    if (!element) throw new Error('Missing editor element: ' + selector);
    return element;
  };

  root.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const button = target.closest<HTMLButtonElement>('button[data-action]');
    if (!button) return;
    if (button.dataset.action === 'reset-filter') {
      const doc = activeDocument();
      const key = button.dataset.filterKey as keyof FilterState | undefined;
      if (!doc || !key) return;
      const selected = doc.adjustmentLayers.find((layer) => layer.id === selectedAdjustmentId());
      if (selected) selected.filters[key] = 0;
      else doc.filters[key] = 0;
      updateRevision(doc);
      updateControls();
      setStatus((selected ? selected.name : 'Base adjustments') + ' · ' + key + ' reset');
      return;
    }
    handleAction(button.dataset.action || '', button);
  });

  filterControls.addEventListener('input', (event) => {
    const target = event.target as HTMLInputElement;
    if (!target.matches('[data-filter]')) return;
    const doc = activeDocument();
    if (!doc) return;
    const key = target.dataset.filter as keyof FilterState;
    const value = Number(target.value);
    const selected = doc.adjustmentLayers.find((layer) => layer.id === selectedAdjustmentId());
    if (selected) selected.filters[key] = value;
    else doc.filters[key] = value;
    const valueLabel = root.querySelector<HTMLElement>('[data-filter-value="' + key + '"]');
    if (valueLabel) valueLabel.textContent = String(value);
    const reset = root.querySelector<HTMLButtonElement>('button[data-action="reset-filter"][data-filter-key="' + key + '"]');
    if (reset) reset.disabled = Number(value) === 0;
    updateRevision(doc);
  });

  window.addEventListener('keydown', (event) => {
    const modifier = event.ctrlKey || event.metaKey;
    if (!modifier) {
      if (event.key.toLowerCase() === 'v') { interactionState.brushActive = true; interactionState.handActive = false; interactionState.loupeActive = false; updateControls(); }
      else if (event.key.toLowerCase() === 'h') handleAction('toggle-hand');
      else if (event.key.toLowerCase() === 'l') handleAction('toggle-loupe');
      else if (event.key.toLowerCase() === 'c') query<HTMLInputElement>('[data-role="crop-x"]')?.focus();
      return;
    }
    const key = event.key.toLowerCase();
    if (key === 'z') {
      event.preventDefault();
      handleAction(event.shiftKey ? 'redo' : 'undo');
    } else if (key === 'o') {
      event.preventDefault();
      fileInput.value = '';
      fileInput.click();
    } else if (key === 's') {
      event.preventDefault();
      const doc = activeDocument();
      if (doc) void saveProjectJson(doc);
    } else if (key === 'e') {
      event.preventDefault();
      handleAction('export');
    }
  });

  fileInput.addEventListener('change', () => {
    if (fileInput.files?.length) void openImageFiles(fileInput.files);
    fileInput.value = '';
  });
  projectInput.addEventListener('change', () => {
    const file = projectInput.files?.[0];
    if (file) void importProjectJson(file);
    projectInput.value = '';
  });
  savedProjects.addEventListener('change', () => {
    const id = savedProjects.value;
    if (id) void loadStoredProject(id);
    savedProjects.value = '';
  });

  const landingFileInput = query<HTMLInputElement>('[data-role="landing-file-input"]');
  landingFileInput.addEventListener('change', () => {
    if (landingFileInput.files?.length) void openImageFiles(landingFileInput.files);
    landingFileInput.value = '';
  });

  emptyState.addEventListener('dragenter', (event) => event.preventDefault());
  emptyState.addEventListener('dragover', (event) => { event.preventDefault(); emptyState.classList.add('is-drag-over'); });
  emptyState.addEventListener('dragleave', () => emptyState.classList.remove('is-drag-over'));
  emptyState.addEventListener('drop', (event) => {
    event.preventDefault();
    emptyState.classList.remove('is-drag-over');
    if (event.dataTransfer?.files.length) void openImageFiles(event.dataTransfer.files);
  });
  window.addEventListener('paste', (event) => {
    if (activeDocument()) return;
    const files = Array.from(event.clipboardData?.files || []).filter((file) => file.type.startsWith('image/'));
    if (files.length) void openImageFiles(files);
  });

  root.addEventListener('wheel', (event) => {
    const target = event.target as HTMLElement;
    const toolbarActions = target.closest<HTMLElement>('.ie-header-actions');
    if (!toolbarActions || toolbarActions.scrollWidth <= toolbarActions.clientWidth) return;
    event.preventDefault();
    const wheelDelta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    toolbarActions.scrollLeft += wheelDelta;
  }, { passive: false });

  query<HTMLElement>('[data-role="mask-layers"]').addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const row = target.closest<HTMLButtonElement>('button[data-mask-id]');
    const doc = activeDocument();
    if (!row || !doc) return;
    doc.activeMaskId = row.dataset.maskId || doc.activeMaskId;
    updateControls();
  });

  for (const [role, property, valueRole] of [
    ['brush-hardness', 'brushHardness', 'brush-hardness-value'],
    ['brush-opacity', 'brushOpacity', 'brush-opacity-value'],
    ['brush-flow', 'brushFlow', 'brush-flow-value'],
  ] as const) {
    query<HTMLInputElement>(`[data-role="${role}"]`).addEventListener('input', (event) => {
      const doc = activeDocument();
      if (!doc) return;
      const value = Number((event.target as HTMLInputElement).value);
      doc[property] = clamp(value, property === 'brushHardness' ? 0 : 1, 100);
      query<HTMLElement>(`[data-role="${valueRole}"]`).textContent = value + '%';
      scheduleAutosave();
    });
  }
  query<HTMLInputElement>('[data-role="mask-feather"]').addEventListener('input', (event) => {
    const doc = activeDocument();
    const layer = doc ? activeMaskLayer(doc) : null;
    if (!doc || !layer) return;
    layer.feather = clamp(Number((event.target as HTMLInputElement).value), 0, 100);
    query<HTMLElement>('[data-role="mask-feather-value"]').textContent = layer.feather + ' px';
    rebuildMaskComposite(doc);
    updateRevision(doc);
  });
  query<HTMLInputElement>('[data-role="mask-enabled"]').addEventListener('input', (event) => {
    const doc = activeDocument();
    if (!doc) return;
    doc.maskEnabled = (event.target as HTMLInputElement).checked;
    updateRevision(doc);
  });
  query<HTMLInputElement>('[data-role="text"]').addEventListener('input', (event) => {
    const doc = activeDocument();
    if (!doc) return;
    doc.text = (event.target as HTMLInputElement).value;
    updateRevision(doc);
  });
  query<HTMLSelectElement>('[data-role="text-font"]').addEventListener('change', (event) => {
    const doc = activeDocument(); if (!doc) return;
    doc.textFont = (event.target as HTMLSelectElement).value;
    updateRevision(doc);
  });
  query<HTMLInputElement>('[data-role="text-color"]').addEventListener('input', (event) => {
    const doc = activeDocument(); if (!doc) return;
    doc.textColor = (event.target as HTMLInputElement).value;
    updateRevision(doc);
  });
  for (const [role, property] of [
    ['text-opacity', 'textOpacity'], ['text-stroke', 'textStroke'], ['text-shadow', 'textShadow'],
  ] as const) {
    query<HTMLInputElement>(`[data-role="${role}"]`).addEventListener('input', (event) => {
      const doc = activeDocument(); if (!doc) return;
      doc[property] = Number((event.target as HTMLInputElement).value);
      updateRevision(doc);
    });
  }
  query<HTMLInputElement>('[data-role="quality"]').addEventListener('input', (event) => {
    const value = Number((event.target as HTMLInputElement).value);
    query<HTMLElement>('[data-role="quality-value"]').textContent = value + '%';
  });
  query<HTMLInputElement>('[data-role="zoom"]').addEventListener('input', (event) => {
    const doc = activeDocument();
    if (!doc) return;
    doc.zoom = clamp(Number((event.target as HTMLInputElement).value) / 100, 0.25, 4);
    doc.panX = 0;
    doc.panY = 0;
    query<HTMLElement>('[data-role="zoom-value"]').textContent = Math.round(doc.zoom * 100) + '%';
    applyCanvasTransform(doc, canvas, overlayCanvas, canvasFrame, canvasScroll);
    refreshCropOverlay();
    updateRevision(doc);
  });

  let viewportResizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    viewportResizeObserver = new ResizeObserver(() => {
      const doc = activeDocument();
      if (doc) {
        applyCanvasTransform(doc, canvas, overlayCanvas, canvasFrame, canvasScroll);
        refreshCropOverlay();
      }
    });
    viewportResizeObserver.observe(canvasScroll);
  }

  return { dispose: () => viewportResizeObserver?.disconnect() };
}
