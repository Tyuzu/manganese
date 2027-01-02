import type { EditorDocument, FilterState } from './types';
import type { EditHistory } from './history';
import { activeMaskLayer } from './masks';
import { applyCanvasTransform } from './presentation';

export interface ImageStudioControlsContext {
  root: HTMLDivElement;
  tabsElement: HTMLElement;
  canvas: HTMLCanvasElement;
  overlayCanvas: HTMLCanvasElement;
  canvasFrame: HTMLDivElement;
  canvasScroll: HTMLElement;
  emptyState: HTMLDivElement;
  documents: Map<string, EditorDocument>;
  editHistory: EditHistory;
  activeDocument: () => EditorDocument | null;
  activeId: () => string | null;
  selectedAdjustmentId: () => string | null;
  setSelectedAdjustmentId: (id: string | null) => void;
  activateDocument: (id: string) => void;
  closeDocument: (id: string) => void;
  updateRevision: (doc: EditorDocument) => void;
  refreshCropOverlay: () => void;
}

export function createImageStudioControls(context: ImageStudioControlsContext) {
  const {
    root,
    tabsElement,
    canvas,
    overlayCanvas,
    canvasFrame,
    canvasScroll,
    emptyState,
    documents,
    editHistory,
    activeDocument,
    activeId,
    selectedAdjustmentId,
    setSelectedAdjustmentId,
    activateDocument,
    closeDocument,
    updateRevision,
    refreshCropOverlay,
  } = context;

  const query = <T extends HTMLElement>(selector: string): T => {
    const element = root.querySelector<T>(selector);
    if (!element) throw new Error('Missing editor element: ' + selector);
    return element;
  };

  function renderTabs(): void {
    const statusWrap = tabsElement.querySelector<HTMLElement>('[data-role="tabs-status"]');
    tabsElement.replaceChildren();

    for (const doc of documents.values()) {
      const tab = document.createElement('div');
      tab.className = 'ie-tab-wrap' + (doc.id === activeId() ? ' active' : '');

      const button = document.createElement('button');
      button.className = 'ie-tab' + (doc.id === activeId() ? ' active' : '');
      button.textContent = doc.name;
      button.title = doc.name;
      button.addEventListener('click', () => activateDocument(doc.id));

      const removeButton = document.createElement('button');
      removeButton.type = 'button';
      removeButton.className = 'ie-tab-close';
      removeButton.textContent = '×';
      removeButton.title = 'Remove document';
      removeButton.setAttribute('aria-label', 'Remove ' + doc.name);
      removeButton.addEventListener('click', (event) => {
        event.stopPropagation();
        closeDocument(doc.id);
      });

      tab.append(button, removeButton);
      tabsElement.appendChild(tab);
    }

    if (statusWrap) tabsElement.appendChild(statusWrap);
  }

  function adjustmentListElement(): HTMLDivElement {
    return query<HTMLDivElement>('[data-role="adjustment-list"]');
  }

  function renderAdjustmentList(doc: EditorDocument): void {
    const list = adjustmentListElement();
    list.replaceChildren();

    doc.adjustmentLayers.forEach((layer, index) => {
      const item = document.createElement('div');
      item.className = 'ie-adjustment-item' + (selectedAdjustmentId() === layer.id ? ' active' : '');

      const select = document.createElement('button');
      select.type = 'button';
      select.className = 'ie-adjustment-select';
      select.textContent = (index + 1) + '. ' + layer.name;
      select.addEventListener('click', () => {
        setSelectedAdjustmentId(layer.id);
        renderAdjustmentList(doc);
        updateControls();
      });

      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'ie-adjustment-toggle';
      toggle.textContent = layer.enabled ? '✓' : '–';
      toggle.setAttribute('aria-label', (layer.enabled ? 'Disable ' : 'Enable ') + layer.name);
      toggle.addEventListener('click', () => {
        layer.enabled = !layer.enabled;
        updateRevision(doc);
        renderAdjustmentList(doc);
      });

      item.append(select, toggle);
      list.append(item);
    });
  }

  function updateControls(): void {
    const doc = activeDocument();
    root.classList.toggle('is-empty', !doc);

    const controls = root.querySelectorAll<HTMLInputElement>('[data-filter]');

    if (!doc) {
      adjustmentListElement().replaceChildren();
      query<HTMLElement>('[data-role="document-info"]').textContent = 'No image open';
      query<HTMLElement>('[data-role="empty"]').hidden = false;
      canvasFrame.hidden = true;
      return;
    }

    emptyState.hidden = true;
    canvasFrame.hidden = false;
    renderAdjustmentList(doc);
    query<HTMLElement>('[data-role="document-info"]').textContent = doc.width + ' × ' + doc.height;

    const selected = doc.adjustmentLayers.find((layer) => layer.id === selectedAdjustmentId());
    for (const input of controls) {
      const key = input.dataset.filter as keyof FilterState;
      const displayed = selected ? selected.filters[key] : doc.filters[key];
      input.value = String(displayed);

      const value = root.querySelector<HTMLElement>('[data-filter-value="' + key + '"]');
      if (value) value.textContent = String(displayed);

      const reset = root.querySelector<HTMLButtonElement>(
        'button[data-action="reset-filter"][data-filter-key="' + key + '"]',
      );
      if (reset) reset.disabled = Number(displayed) === 0;
    }

    query<HTMLInputElement>('[data-role="zoom"]').value = String(Math.round(doc.zoom * 100));
    query<HTMLElement>('[data-role="zoom-value"]').textContent = Math.round(doc.zoom * 100) + '%';
    applyCanvasTransform(doc, canvas, overlayCanvas, canvasFrame, canvasScroll);
    refreshCropOverlay();

    query<HTMLInputElement>('[data-role="brush-size"]').value = String(doc.brushSize);
    query<HTMLElement>('[data-role="brush-value"]').textContent = doc.brushSize + ' px';
    query<HTMLInputElement>('[data-role="mask-enabled"]').checked = doc.maskEnabled;

    const hardness = query<HTMLInputElement>('[data-role="brush-hardness"]');
    hardness.value = String(doc.brushHardness);
    query<HTMLElement>('[data-role="brush-hardness-value"]').textContent = doc.brushHardness + '%';
    const opacity = query<HTMLInputElement>('[data-role="brush-opacity"]');
    opacity.value = String(doc.brushOpacity);
    query<HTMLElement>('[data-role="brush-opacity-value"]').textContent = doc.brushOpacity + '%';
    const flow = query<HTMLInputElement>('[data-role="brush-flow"]');
    flow.value = String(doc.brushFlow);
    query<HTMLElement>('[data-role="brush-flow-value"]').textContent = doc.brushFlow + '%';
    const feather = query<HTMLInputElement>('[data-role="mask-feather"]');
    const activeLayer = activeMaskLayer(doc);
    feather.value = String(activeLayer?.feather || 0);
    query<HTMLElement>('[data-role="mask-feather-value"]').textContent = (activeLayer?.feather || 0) + ' px';

    root.querySelectorAll<HTMLButtonElement>('[data-action^="mask-tool-"]').forEach((button) => {
      const tool = button.dataset.action?.replace('mask-tool-', '');
      button.classList.toggle('active', doc.maskTool === tool);
    });
    root.querySelector<HTMLButtonElement>('[data-action="toggle-mask-erase"]')?.classList.toggle('active', doc.brushErase);

    const layersElement = query<HTMLElement>('[data-role="mask-layers"]');
    layersElement.replaceChildren();
    for (const layer of doc.maskLayers) {
      const row = document.createElement('div');
      row.className = 'ie-mask-layer-row' + (layer.id === doc.activeMaskId ? ' active' : '');

      const select = document.createElement('button');
      select.type = 'button';
      select.className = 'ie-mask-layer-select';
      select.dataset.maskId = layer.id;
      const thumb = document.createElement('canvas');
      thumb.width = 48;
      thumb.height = 32;
      thumb.getContext('2d')?.drawImage(layer.canvas, 0, 0, thumb.width, thumb.height);
      const label = document.createElement('span');
      label.textContent = `${layer.name}${layer.inverted ? ' · Inverted' : ''}`;
      select.append(thumb, label);

      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'ie-mask-layer-toggle';
      toggle.dataset.maskId = layer.id;
      toggle.textContent = layer.enabled ? '✓' : '–';
      toggle.setAttribute('aria-label', `${layer.enabled ? 'Disable' : 'Enable'} ${layer.name}`);
      row.append(select, toggle);
      layersElement.append(row);
    }

    root.querySelectorAll<HTMLButtonElement>('[data-action="undo"], [data-action="redo"]').forEach((button) => {
      const undo = button.dataset.action === 'undo';
      button.disabled = undo ? !editHistory.canUndo(doc.id) : !editHistory.canRedo(doc.id);
    });

    query<HTMLInputElement>('[data-role="straighten"]').value = String(doc.straighten);
    for (const role of ['shadows', 'highlights', 'blacks', 'whites', 'red', 'green', 'blue'] as const) {
      query<HTMLInputElement>(`[data-role="${role}"]`).value = String(doc.tone[role]);
    }
    query<HTMLSelectElement>('[data-role="text-font"]').value = doc.textFont;
    query<HTMLInputElement>('[data-role="text-color"]').value = doc.textColor;
    query<HTMLInputElement>('[data-role="text-opacity"]').value = String(doc.textOpacity);
    query<HTMLInputElement>('[data-role="text-stroke"]').value = String(doc.textStroke);
    query<HTMLInputElement>('[data-role="text-shadow"]').value = String(doc.textShadow);
    query<HTMLInputElement>('[data-role="text"]').value = doc.text;
    drawHistogram();

    const activeCrop = doc.crop || { x: 0, y: 0, width: doc.width, height: doc.height };
    query<HTMLInputElement>('[data-role="crop-x"]').value = String(activeCrop.x);
    query<HTMLInputElement>('[data-role="crop-y"]').value = String(activeCrop.y);
    query<HTMLInputElement>('[data-role="crop-width"]').value = String(activeCrop.width);
    query<HTMLInputElement>('[data-role="crop-height"]').value = String(activeCrop.height);
  }

  function drawHistogram(): void {
    const histogramCanvas = root.querySelector<HTMLCanvasElement>('[data-role="histogram"]');
    const ctx = histogramCanvas?.getContext('2d');
    if (!histogramCanvas || !ctx) return;

    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, histogramCanvas.width, histogramCanvas.height);
    if (!canvas.width || !canvas.height) return;

    const temp = document.createElement('canvas');
    temp.width = 128;
    temp.height = 128;
    const tempCtx = temp.getContext('2d', { willReadFrequently: true });
    if (!tempCtx) return;

    tempCtx.drawImage(canvas, 0, 0, temp.width, temp.height);
    let pixels: Uint8ClampedArray;
    try {
      pixels = tempCtx.getImageData(0, 0, temp.width, temp.height).data;
    } catch {
      return;
    }

    const bins = new Uint32Array(256);
    for (let i = 0; i < pixels.length; i += 4) {
      bins[Math.round(pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722)]++;
    }

    const max = Math.max(...bins);
    ctx.fillStyle = 'rgba(180,190,205,0.85)';
    for (let i = 0; i < 256; i++) {
      const height = max ? bins[i] / max * (histogramCanvas.height - 8) : 0;
      ctx.fillRect(i / 256 * histogramCanvas.width, histogramCanvas.height - height, histogramCanvas.width / 256 + 1, height);
    }
  }

  return { renderTabs, renderAdjustmentList, updateControls };
}
