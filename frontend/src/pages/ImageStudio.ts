import '../../css/imagestudio.css';
import { consumePendingMediaUpload } from './upload-handoff';
import { globalToast } from '../components/ui/notifications';

async function importRemote<T>(url: string): Promise<T> {
  return await import(/* @vite-ignore */ url);
}

import {
  DEFAULT_FILTERS,
  type EditorDocument,
  type ExportMime,
  type FilterState,
  type RenderResult,
  type StoredProject,
} from './image-studio/types';
import {
  BitmapCache,
  WorkerRenderer,
  canvasToBlob,
  clamp,
  getGeometry,
  normalizedRotation,
  renderFallback,
  stateFromDocument,
} from './image-studio/renderer';
import { ProjectDatabase } from './image-studio/storage';
import { buildFilterControls, buildImageStudioShell, selectImageStudioPanel } from './image-studio/dom';
import {
  createDocumentFromBlob,
  getPreviewDimensions,
  previewCacheKey,
  readCropInputs,
  resizeMaskCanvas,
} from './image-studio/document';
import {
  downloadRenderResult,
  exportImage as exportImageWithRenderer,
} from './image-studio/export';
import {
  buildPortableProject,
  exportProjectJson as saveProjectJson,
  parseProjectJson,
} from './image-studio/project';
import ExifReader from 'exifreader';
import { EditHistory } from './image-studio/history';
import {
  activeMaskLayer as getActiveMaskLayer,
} from './image-studio/masks';
import {
  applyCanvasTransform as applyCanvasTransformExternal,
} from './image-studio/presentation';
import { mergeAdjustmentFilters as mergedAdjustmentFilters } from './image-studio/adjustments';
import { getRememberedActiveProject, rememberActiveProject } from './image-studio/active-project';
import { createCropOverlay } from './image-studio/crop-overlay';

export function createImageEditorPage(): HTMLDivElement {
  const pendingUpload = consumePendingMediaUpload('/images');
  const root = buildImageStudioShell();

  let renderer = new WorkerRenderer();
  const database = new ProjectDatabase();
  const bitmapCache = new BitmapCache(8);
  const editHistory = new EditHistory();

  const documents = new Map<string, EditorDocument>();

  let activeId: string | null = null;
  let activeJob = 0;
  let renderVersion = 0;
  let renderTimer = 0;
  let animationFrame = 0;
  let autosaveTimer = 0;
  let brushActive = false;
  let handActive = false;
  let loupeActive = false;
  let selectedAdjustmentId: string | null = null;
  let painting = false;
  let panning = false;
  let lastPaintPoint: { x: number; y: number } | null = null;
  let lastPanPoint: { x: number; y: number } | null = null;
  const touchPointers = new Map<number, { x: number; y: number }>();
  let pinchDistance = 0;

  let polygonPoints: Array<{ x: number; y: number }> = [];
  let ellipseStart: { x: number; y: number } | null = null;

  const query = <T extends HTMLElement>(selector: string): T => {
    const element = root.querySelector<T>(selector);

    if (!element) {
      throw new Error("Missing editor element: " + selector);
    }

    return element;
  };

  const loaderElement = query<HTMLElement>('[data-role="loader"]');

  const canvas = query<HTMLCanvasElement>('[data-role="canvas"]');
  const overlayCanvas = query<HTMLCanvasElement>('[data-role="mask-overlay"]');
  const loupeCanvas = query<HTMLCanvasElement>('[data-role="loupe"]');
  const canvasFrame = query<HTMLDivElement>('[data-role="canvas-frame"]');
  const canvasScroll = root.querySelector<HTMLElement>('.ie-canvas-scroll') as HTMLElement;

  const emptyState = query<HTMLDivElement>('[data-role="empty"]');
  const tabsElement = query<HTMLElement>('[data-role="tabs"]');
  const filterControls = query<HTMLDivElement>('[data-role="filter-controls"]');

  const fileInput = query<HTMLInputElement>('[data-role="file-input"]');
  const projectInput = query<HTMLInputElement>('[data-role="project-input"]');

  const fileFormat = query<HTMLSelectElement>('[data-role="export-format"]');
  const savedProjects = query<HTMLSelectElement>('[data-role="saved-projects"]');

  const canvasContext = canvas.getContext("2d") as CanvasRenderingContext2D | null;

  if (!canvasContext) {
    throw new Error("Could not initialize editor canvas.");
  }

  buildFilterControls(filterControls);

  let loadingCount = 0;

  function setLoading(loading: boolean): void {
    loadingCount = Math.max(0, loading ? loadingCount + 1 : loadingCount - 1);
    loaderElement.hidden = loadingCount === 0;
  }

  function setStatus(message: string): void {
    globalToast.show({
      message,
      variant: message.toLowerCase().includes('failed') || message.toLowerCase().includes('error')
        ? 'error'
        : 'info',
      durationMs: 2200,
    });
  }

  function activeDocument(): EditorDocument | null {
    if (!activeId) return null;
    return documents.get(activeId) || null;
  }

  const cropOverlay = createCropOverlay({
    root,
    canvasFrame,
    getDocument: activeDocument,
    isCropActive: () =>
      root.querySelector<HTMLElement>(
        '.ie-sidebar-tabs [role="tab"][data-panel="crop"].active'
      ) !== null,
    onApply: (doc, crop) => {
      doc.crop = crop;
      resizeMaskCanvas(doc, true);
      updateRevision(doc);
      updateControls();
      setStatus('Crop applied');
    },
  });

  const refreshCropOverlay = (): void => {
    cropOverlay.refresh();
  };

  function updateRevision(doc: EditorDocument): void {
    doc.revision++;
    scheduleRender(45);
    scheduleAutosave();
    renderTabs();
  }

  function closeDocument(id: string): void {
    const doc = documents.get(id);

    if (!doc) return;

    renderer.unload(doc.id);
    doc.bitmap.close();
    documents.delete(id);

    if (activeJob) {
      renderer.cancel(activeJob);
      activeJob = 0;
    }

    bitmapCache.clear();

    if (activeId === id) {
      activeId = documents.size
        ? Array.from(documents.keys()).slice(-1)[0] || null
        : null;
      rememberActiveProject(activeId);
    }

    brushActive = false;

    renderTabs();
    updateControls();

    if (activeId) {
      scheduleRender(0);
    } else {
      canvas.width = 1;
      canvas.height = 1;
      setStatus("No document open");
    }
  }

  function refreshRendererStatus(): void {
    // Renderer status is intentionally not displayed in the editor footer.
  }

  async function flushAllDocuments(): Promise<void> {
    window.clearTimeout(renderTimer);
    window.clearTimeout(autosaveTimer);

    if (animationFrame) {
      cancelAnimationFrame(animationFrame);
      animationFrame = 0;
    }

    if (activeJob) {
      renderer.cancel(activeJob);
      activeJob = 0;
    }

    renderVersion++;

    for (const doc of documents.values()) {
      renderer.unload(doc.id);
      doc.bitmap.close();

      const maskCtx = doc.maskCanvas.getContext("2d");
      maskCtx?.clearRect(0, 0, doc.maskCanvas.width, doc.maskCanvas.height);
      doc.maskCanvas.width = 1;
      doc.maskCanvas.height = 1;
    }

    documents.clear();
    activeId = null;
    rememberActiveProject(null);
    brushActive = false;
    painting = false;
    panning = false;
    lastPaintPoint = null;
    bitmapCache.clear();

    try {
      await database.clearAll();
      savedProjects.replaceChildren();
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "Saved projects";
      savedProjects.appendChild(placeholder);
    } catch {
      // Keep the empty state consistent even if local storage is unavailable.
    }

    renderer.dispose();
    renderer = new WorkerRenderer();
    refreshRendererStatus();

    renderTabs();
    updateControls();
    canvas.width = 1;
    canvas.height = 1;
    overlayCanvas.width = 1;
    overlayCanvas.height = 1;
    overlayCanvas.style.display = "none";
    setStatus("Memory flushed");
  }

  function renderTabs(): void {
    const statusWrap = tabsElement.querySelector<HTMLElement>('[data-role="tabs-status"]');
    tabsElement.replaceChildren();

    for (const doc of documents.values()) {
      const tab = document.createElement("div");
      tab.className = "ie-tab-wrap" + (doc.id === activeId ? " active" : "");

      const button = document.createElement("button");
      button.className = "ie-tab" + (doc.id === activeId ? " active" : "");
      button.textContent = doc.name;
      button.title = doc.name;

      button.addEventListener("click", () => {
        activateDocument(doc.id);
      });

      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "ie-tab-close";
      removeButton.textContent = "×";
      removeButton.title = "Remove document";
      removeButton.setAttribute("aria-label", "Remove " + doc.name);
      removeButton.addEventListener("click", (event) => {
        event.stopPropagation();
        closeDocument(doc.id);
      });

      tab.appendChild(button);
      tab.appendChild(removeButton);
      tabsElement.appendChild(tab);
    }

    if (statusWrap) {
      tabsElement.appendChild(statusWrap);
    }
  }

  function adjustmentListElement(): HTMLDivElement {
    return query<HTMLDivElement>('[data-role="adjustment-list"]');
  }

  function renderAdjustmentList(doc: EditorDocument): void {
    const list = adjustmentListElement();
    list.replaceChildren();

    doc.adjustmentLayers.forEach((layer, index) => {
      const item = document.createElement('div');
      item.className = 'ie-adjustment-item' + (selectedAdjustmentId === layer.id ? ' active' : '');

      const select = document.createElement('button');
      select.type = 'button';
      select.className = 'ie-adjustment-select';
      select.textContent = (index + 1) + '. ' + layer.name;
      select.addEventListener('click', () => {
        selectedAdjustmentId = layer.id;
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
    root.classList.toggle("is-empty", !doc);

    const controls = root.querySelectorAll<
      HTMLInputElement
    >("[data-filter]");

    if (!doc) {
      adjustmentListElement().replaceChildren();
      query<HTMLElement>('[data-role="document-info"]').textContent =
        "No image open";

      query<HTMLElement>('[data-role="empty"]').hidden = false;
      canvasFrame.hidden = true;

      return;
    }

    emptyState.hidden = true;
    canvasFrame.hidden = false;
    renderAdjustmentList(doc);

    query<HTMLElement>('[data-role="document-info"]').textContent =
      doc.width + " × " + doc.height;

    const selected = doc.adjustmentLayers.find((layer) => layer.id === selectedAdjustmentId);

    for (const input of controls) {
      const key = input.dataset.filter as keyof FilterState;
      const displayed = selected ? selected.filters[key] : doc.filters[key];

      input.value = String(displayed);

      const value = root.querySelector<HTMLElement>(
        '[data-filter-value="' + key + '"]'
      );

      if (value) {
        value.textContent = String(displayed);
      }

      const reset = root.querySelector<HTMLButtonElement>(
        'button[data-action="reset-filter"][data-filter-key="' + key + '"]'
      );
      if (reset) reset.disabled = Number(displayed) === 0;
    }

    query<HTMLInputElement>('[data-role="zoom"]').value =
      String(Math.round(doc.zoom * 100));

    query<HTMLElement>('[data-role="zoom-value"]').textContent =
      Math.round(doc.zoom * 100) + "%";

    applyCanvasTransformExternal(doc, canvas, overlayCanvas, canvasFrame, canvasScroll);
    refreshCropOverlay();

    query<HTMLInputElement>('[data-role="brush-size"]').value =
      String(doc.brushSize);

    query<HTMLElement>('[data-role="brush-value"]').textContent =
      doc.brushSize + " px";

    query<HTMLInputElement>('[data-role="mask-enabled"]').checked =
      doc.maskEnabled;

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
    const activeLayer = getActiveMaskLayer(doc);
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
      const thumbContext = thumb.getContext('2d');
      thumbContext?.drawImage(layer.canvas, 0, 0, thumb.width, thumb.height);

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
    for (const role of ['shadows','highlights','blacks','whites','red','green','blue'] as const) {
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
    temp.width = 128; temp.height = 128;
    const tempCtx = temp.getContext('2d', { willReadFrequently: true });
    if (!tempCtx) return;

    tempCtx.drawImage(canvas, 0, 0, temp.width, temp.height);
    let pixels: Uint8ClampedArray;
    try { pixels = tempCtx.getImageData(0, 0, temp.width, temp.height).data; } catch { return; }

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

  function updateMaskOverlay(doc: EditorDocument): void {
    if (!brushActive || !doc.hasMask || canvas.width < 1 || canvas.height < 1) {
      overlayCanvas.style.display = "none";
      return;
    }

    overlayCanvas.width = canvas.width;
    overlayCanvas.height = canvas.height;

    const ctx = overlayCanvas.getContext("2d");

    if (!ctx) return;

    ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
    ctx.drawImage(
      doc.maskCanvas,
      0,
      0,
      overlayCanvas.width,
      overlayCanvas.height
    );

    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = "rgba(255, 65, 65, 0.8)";
    ctx.fillRect(0, 0, overlayCanvas.width, overlayCanvas.height);
    ctx.globalCompositeOperation = "source-over";

    overlayCanvas.style.display = "block";
  }

  function applyCanvasTransform(doc: EditorDocument): void {
    const geometry = getGeometry(doc);
    const viewportWidth = canvasScroll?.clientWidth || 1080;
    const viewportHeight = canvasScroll?.clientHeight || 720;
    const availableWidth = Math.max(1, viewportWidth - 24);
    const availableHeight = Math.max(1, viewportHeight - 24);
    const fit = Math.min(
      1,
      availableWidth / geometry.width,
      availableHeight / geometry.height,
    );

    const cssWidth = Math.max(1, geometry.width * fit * doc.zoom);
    const cssHeight = Math.max(1, geometry.height * fit * doc.zoom);

    canvas.style.width = cssWidth + "px";
    canvas.style.height = cssHeight + "px";

    overlayCanvas.style.width = cssWidth + "px";
    overlayCanvas.style.height = cssHeight + "px";

    canvasFrame.style.width = cssWidth + "px";
    canvasFrame.style.height = cssHeight + "px";
    canvasFrame.style.transform = "translate(" + doc.panX + "px, " + doc.panY + "px)";
  }

  function drawPreview(bitmap: ImageBitmap, doc: EditorDocument): void {
    if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;

      overlayCanvas.width = bitmap.width;
      overlayCanvas.height = bitmap.height;
    }

    const ctx = canvasContext;
    if (!ctx) {
      return;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    applyCanvasTransform(doc);
  }

  async function renderPreview(): Promise<void> {
    const doc = activeDocument();

    if (!doc) return;

    const currentVersion = ++renderVersion;

    if (activeJob) {
      renderer.cancel(activeJob);
      activeJob = 0;
    }

    const dimensions = getPreviewDimensions(doc);
    const { width, height } = dimensions;

    const key = previewCacheKey(doc, width, height);
    const cached = bitmapCache.get(key);

    if (cached) {
      drawPreview(cached, doc);
      return;
    }

    setStatus("Rendering preview…");
    setLoading(true);

    let maskBitmap: ImageBitmap | null = null;

    try {
      if (doc.hasMask && doc.maskEnabled) {
        maskBitmap = await createImageBitmap(doc.maskCanvas);
      }

      if (currentVersion !== renderVersion) {
        maskBitmap?.close();
        return;
      }

      let result: RenderResult;

      if (renderer.available) {
        const render = renderer.render(
          {
            docId: doc.id,
            width,
            height,
            crop: getGeometry(doc).crop,
            rotation: doc.rotation,
            flipX: doc.flipX,
            flipY: doc.flipY,
            filters: mergedAdjustmentFilters(doc),
            maskEnabled: doc.maskEnabled,
            isExport: false,
            text: doc.text,
            tone: doc.tone,
            textFont: doc.textFont,
            textColor: doc.textColor,
            textOpacity: doc.textOpacity,
            textStroke: doc.textStroke,
            textShadow: doc.textShadow,
            comparison: doc.comparison,
          },
          maskBitmap
        );

        maskBitmap = null;
        activeJob = render.id;

        try {
          result = await Promise.race([
            render.promise,
            new Promise<never>((_, reject) => {
              window.setTimeout(() => reject(new Error("Preview worker timed out.")), 5000);
            }),
          ]);
        } catch {
          result = await renderFallback(
            doc,
            width,
            height,
            null,
            null,
            0.92
          );
        }

        if (activeJob === render.id) {
          activeJob = 0;
        }
      } else {
        result = await renderFallback(
          doc,
          width,
          height,
          maskBitmap,
          null,
          0.92
        );

        maskBitmap?.close();
        maskBitmap = null;
      }

      if (!result.bitmap || result.width <= 0 || result.height <= 0) {
        result = await renderFallback(
          doc,
          width,
          height,
          null,
          null,
          0.92
        );
      }

      const bitmap = result.bitmap;
      if (!bitmap) {
        throw new Error("Preview renderer returned no bitmap.");
      }

      if (currentVersion !== renderVersion) {
        bitmap.close();
        return;
      }

      bitmapCache.set(key, bitmap);
      drawPreview(bitmap, doc);

      setStatus("Preview updated");
    } catch (error) {
      maskBitmap?.close();

      if (
        error instanceof DOMException &&
        error.name === "AbortError"
      ) {
        return;
      }

      const message = error instanceof Error ? error.message : "Rendering failed";

      if (message.includes("The source image is no longer available in the worker.")) {
        setStatus("Preparing preview…");
        window.setTimeout(() => {
          scheduleRender(100);
        }, 150);
        return;
      }

      setStatus(message);
    } finally {
      setLoading(false);
    }
  }

  function scheduleRender(delay = 55): void {
    window.clearTimeout(renderTimer);

    renderTimer = window.setTimeout(() => {
      if (animationFrame) {
        cancelAnimationFrame(animationFrame);
      }

      animationFrame = requestAnimationFrame(() => {
        void renderPreview();
      });
    }, delay);
  }

  async function saveDocument(doc: EditorDocument): Promise<boolean> {
    try {
      let maskBlob: Blob | null = null;

      if (doc.hasMask) {
        maskBlob = await canvasToBlob(doc.maskCanvas, "image/png");
      }

      let thumbnail: Blob | null = null;
      const thumbnailCanvas = document.createElement("canvas");
      const thumbnailScale = Math.min(1, 240 / Math.max(doc.width, doc.height));
      thumbnailCanvas.width = Math.max(1, Math.round(doc.width * thumbnailScale));
      thumbnailCanvas.height = Math.max(1, Math.round(doc.height * thumbnailScale));
      const thumbnailContext = thumbnailCanvas.getContext("2d");

      if (thumbnailContext) {
        thumbnailContext.drawImage(doc.bitmap, 0, 0, thumbnailCanvas.width, thumbnailCanvas.height);
        thumbnail = await canvasToBlob(thumbnailCanvas, "image/jpeg", 0.82);
      }

      const record: StoredProject = {
        id: doc.id,
        name: doc.name,
        updatedAt: Date.now(),
        state: stateFromDocument(doc),
        source: doc.source,
        mask: maskBlob,
        thumbnail,
      };

      await database.put(record);

      setStatus("Saved locally");
      refreshSavedProjects();
      return true;
    } catch (error) {
      setStatus(
        error instanceof Error
          ? "Autosave failed: " + error.message
          : "Autosave failed"
      );
      return false;
    }
  }

  function scheduleAutosave(): void {
    window.clearTimeout(autosaveTimer);

    autosaveTimer = window.setTimeout(() => {
      const doc = activeDocument();

      if (doc) {
        void saveDocument(doc);
      }
    }, 550);
  }

  async function refreshSavedProjects(): Promise<void> {
    try {
      const records = await database.all();

      records.sort((a, b) => b.updatedAt - a.updatedAt);

      savedProjects.replaceChildren();

      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "Saved projects";
      savedProjects.appendChild(placeholder);

      for (const record of records) {
        const option = document.createElement("option");
        option.value = record.id;

        const date = new Date(record.updatedAt);

        option.textContent =
          record.name + " · " +
          date.toLocaleDateString();

        savedProjects.appendChild(option);
      }
    } catch {
      // IndexedDB may be disabled. Editing still works for this session.
    }
  }

  async function registerDocument(doc: EditorDocument): Promise<void> {
    documents.set(doc.id, doc);

    // Save the original image and its initial edit state before presenting it
    // as the active project, so a quick reload can restore it from IndexedDB.
    const saved = await saveDocument(doc);
    if (saved) rememberActiveProject(doc.id);

    if (renderer.available) {
      const workerBitmap = await createImageBitmap(doc.bitmap);
      renderer.load(doc.id, workerBitmap);
    }

    activeId = doc.id;

    renderTabs();
    updateControls();
    requestAnimationFrame(() => {
      scheduleRender(0);
      void renderPreview();
    });
    try {
      const tags = ExifReader.load(await doc.source.arrayBuffer(), { expanded: true });
      const count = Object.values(tags).reduce((sum, group) => sum + (typeof group === 'object' && group ? Object.keys(group).length : 0), 0);
      if (count) setStatus(`Metadata loaded · ${count} fields`);
    } catch {
      // Metadata is optional; unsupported formats remain editable.
    }
  }

  async function openImageFiles(files: FileList | File[]): Promise<void> {
    for (const file of Array.from(files)) {
      if (!file.type.startsWith("image/") && !/\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i.test(file.name)) continue;

      setLoading(true);

      try {
        setStatus("Opening " + file.name + "…");

        const doc = await createDocumentFromBlob(file, file.name);

        await registerDocument(doc);
      } catch (error) {
        setStatus(
          error instanceof Error
            ? "Could not open image: " + error.message
            : "Could not open image"
        );
      } finally {
        setLoading(false);
      }
    }
  }

  async function loadStoredProject(id: string): Promise<void> {
    if (documents.has(id)) {
      activateDocument(id);
      return;
    }

    try {
      setStatus("Loading saved project…");

      const record = await database.get(id);

      if (!record) {
        setStatus("Saved project not found");
        return;
      }

      const doc = await createDocumentFromBlob(
        record.source,
        record.name,
        record.state,
        record.mask
      );

      await registerDocument(doc);
      setStatus("Project restored");
    } catch (error) {
      setStatus(
        error instanceof Error
          ? "Could not restore project: " + error.message
          : "Could not restore project"
      );
    }
  }

  function activateDocument(id: string): void {
    if (!documents.has(id)) return;

    if (activeJob) {
      renderer.cancel(activeJob);
      activeJob = 0;
    }

    activeId = id;
    rememberActiveProject(id);
    brushActive = false;

    renderTabs();
    updateControls();
    scheduleRender(120);
  }

  async function shareProject(): Promise<void> {
    const doc = activeDocument();
    if (!doc) {
      setStatus("Open a document before sharing");
      return;
    }

    try {
      setStatus("Preparing project to share…");
      const project = await buildPortableProject(doc);
      const file = new File([JSON.stringify(project)], doc.name.replace(/\.[^.]+$/, '') + '.image-studio.json', { type: 'application/json' });

      if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
        await navigator.share({ title: doc.name, text: 'Image Studio project', files: [file] });
        setStatus("Project shared");
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(JSON.stringify(project));
        setStatus("Portable project JSON copied to clipboard");
      } else {
        await saveProjectJson(doc);
        setStatus("Project downloaded for sharing");
      }
    } catch (error) {
      setStatus(error instanceof Error ? "Share failed: " + error.message : "Share failed");
    }
  }

  async function importProjectJson(file: File): Promise<void> {
    try {
      setStatus("Importing project…");
      const parsed = await parseProjectJson(file);
      const doc = await createDocumentFromBlob(parsed.source, parsed.state.name || "Imported project", { ...parsed.state, id: crypto.randomUUID() }, parsed.mask);
      await registerDocument(doc);
      setStatus("Project imported");
    } catch (error) {
      setStatus(error instanceof Error ? "Project import failed: " + error.message : "Project import failed");
    }
  }

  async function exportImage(): Promise<void> {
    const doc = activeDocument();
    if (!doc) return;

    const button = root.querySelector<HTMLButtonElement>('[data-action="export"]');
    const mime = fileFormat.value as ExportMime;
    const dialogQuality = query<HTMLInputElement>('[data-role="dialog-quality"]');
    const sidebarQuality = query<HTMLInputElement>('[data-role="quality"]');
    const quality = Number(dialogQuality?.value || sidebarQuality.value) / 100;

    button?.setAttribute("disabled", "true");

    try {
      setStatus("Preparing full-resolution export…");
      const result = await exportImageWithRenderer(doc, renderer, mime === 'application/pdf' ? 'image/png' : mime, quality, setStatus);
      if (mime === 'application/pdf') {
        const { jsPDF } = await importRemote<any>('https://esm.sh/jspdf@4.2.1');
        const pdf = new jsPDF({ orientation: result.width >= result.height ? 'landscape' : 'portrait', unit: 'px', format: [result.width, result.height], hotfixes: ['px_scaling'] });
        if (!result.blob) throw new Error('Could not prepare PDF image');
        const dataUrl = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error); reader.readAsDataURL(result.blob!); });
        pdf.addImage(dataUrl, 'PNG', 0, 0, result.width, result.height);
        pdf.save(doc.name.replace(/\.[^.]+$/, '') + '-edited.pdf');
      } else {
        downloadRenderResult(doc, result, mime);
      }
    } catch (error) {
      setStatus(error instanceof Error ? "Export failed: " + error.message : "Export failed");
    } finally {
      button?.removeAttribute("disabled");
    }
  }

  function snapshotActiveMask(doc: EditorDocument): void {
    const layer = doc.maskLayers.find((item) => item.id === doc.activeMaskId);
    if (!layer) return;
    const snapshot = document.createElement('canvas');
    snapshot.width = layer.canvas.width;
    snapshot.height = layer.canvas.height;
    snapshot.getContext('2d')?.drawImage(layer.canvas, 0, 0);
    layer.history.push(snapshot);
    if (layer.history.length > 20) layer.history.shift();
  }

  function activeMaskLayer(): import('./image-studio/types').MaskLayer | null {
    const doc = activeDocument();
    if (!doc) return null;
    return doc.maskLayers.find((layer) => layer.id === doc.activeMaskId) || doc.maskLayers[0] || null;
  }

  function rebuildMaskComposite(doc: EditorDocument): void {
    const ctx = doc.maskCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, doc.maskCanvas.width, doc.maskCanvas.height);
    for (const layer of doc.maskLayers) {
      if (layer.enabled) ctx.drawImage(layer.canvas, 0, 0);
    }
    doc.maskRevision++;
  }

  function updateMaskPoint(event: PointerEvent): void {
    const doc = activeDocument();

    if (!doc || !brushActive || !painting) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const x = ((event.clientX - rect.left) / rect.width) * doc.maskCanvas.width;
    const y = ((event.clientY - rect.top) / rect.height) * doc.maskCanvas.height;
    const radius = doc.brushSize * (doc.maskCanvas.width / Math.max(1, rect.width));
    const layer = activeMaskLayer();
    if (!layer) return;

    const ctx = layer.canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.globalCompositeOperation = doc.brushErase ? 'destination-out' : 'source-over';
    ctx.globalAlpha = Math.max(0.01, (doc.brushOpacity / 100) * (doc.brushFlow / 100));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const hardness = clamp(doc.brushHardness / 100, 0, 1);
    const drawDot = (pointX: number, pointY: number) => {
      const gradient = ctx.createRadialGradient(pointX, pointY, radius / 2 * hardness, pointX, pointY, radius / 2);
      gradient.addColorStop(0, 'rgba(255,255,255,1)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(pointX, pointY, radius / 2, 0, Math.PI * 2);
      ctx.fill();
    };

    if (!lastPaintPoint) drawDot(x, y);
    else {
      const distance = Math.hypot(x - lastPaintPoint.x, y - lastPaintPoint.y);
      const steps = Math.max(1, Math.ceil(distance / Math.max(1, radius * 0.15)));
      for (let index = 1; index <= steps; index++) {
        const amount = index / steps;
        drawDot(lastPaintPoint.x + (x - lastPaintPoint.x) * amount, lastPaintPoint.y + (y - lastPaintPoint.y) * amount);
      }
    }

    ctx.restore();
    lastPaintPoint = { x, y };
    rebuildMaskComposite(doc);
    doc.hasMask = true;
    doc.maskRevision++;

    updateMaskOverlay(doc);
    scheduleRender(90);
    scheduleAutosave();
  }

  function finishPanning(): void {
    if (!panning) return;

    panning = false;
    lastPanPoint = null;
    canvas.style.cursor = handActive ? "grab" : brushActive ? "crosshair" : "default";
  }

  function updateCanvasPan(doc: EditorDocument, deltaX: number, deltaY: number): void {
    doc.panX += deltaX;
    doc.panY += deltaY;
    canvasFrame.style.transform = `translate(${doc.panX}px, ${doc.panY}px)`;
  }

  function touchPinchMetrics(): { distance: number; center: { x: number; y: number } } | null {
    if (touchPointers.size < 2) return null;

    const points = Array.from(touchPointers.values()).slice(0, 2);
    const dx = points[1].x - points[0].x;
    const dy = points[1].y - points[0].y;

    return {
      distance: Math.max(1, Math.hypot(dx, dy)),
      center: {
        x: (points[0].x + points[1].x) / 2,
        y: (points[0].y + points[1].y) / 2,
      },
    };
  }

  function resetTouchPinch(): void {
    pinchDistance = 0;
  }

  canvas.addEventListener("pointerdown", (event) => {
    const doc = activeDocument();

    if (!doc) return;

    if (event.pointerType === "touch") {
      event.preventDefault();
      touchPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      canvas.setPointerCapture(event.pointerId);

      if (touchPointers.size === 2) {
        const pinch = touchPinchMetrics();
        if (pinch) {
          pinchDistance = pinch.distance;
          panning = false;
          lastPanPoint = null;
          finishPainting();
          canvas.style.cursor = "grabbing";
        }
        return;
      }

      if (brushActive) {
        painting = true;
        lastPaintPoint = null;
        editHistory.push(doc);
        snapshotActiveMask(doc);

        canvas.setPointerCapture(event.pointerId);
        return;
      } else {
        panning = true;
        lastPanPoint = { x: event.clientX, y: event.clientY };
        canvas.style.cursor = "grabbing";
      }
      return;
    }

    if (brushActive) {
      if (doc.maskTool === 'ellipse') {
        const rect = canvas.getBoundingClientRect();
        ellipseStart = {
          x: (event.clientX - rect.left) / rect.width * doc.maskCanvas.width,
          y: (event.clientY - rect.top) / rect.height * doc.maskCanvas.height,
        };
        canvas.setPointerCapture(event.pointerId);
        return;
      }

      if (doc.maskTool === 'polygon') {
        const rect = canvas.getBoundingClientRect();
        polygonPoints.push({
          x: (event.clientX - rect.left) / rect.width * doc.maskCanvas.width,
          y: (event.clientY - rect.top) / rect.height * doc.maskCanvas.height,
        });
        if (polygonPoints.length >= 3 && event.detail >= 2) {
          const layer = activeMaskLayer();
          if (layer) {
            editHistory.push(doc);
            snapshotActiveMask(doc);
            const ctx = layer.canvas.getContext('2d');
            ctx?.beginPath();
            ctx?.moveTo(polygonPoints[0].x, polygonPoints[0].y);
            for (const point of polygonPoints.slice(1)) ctx?.lineTo(point.x, point.y);
            ctx?.closePath();
            if (ctx) ctx.fillStyle = 'rgba(255,255,255,1)';
            ctx?.fill();
            rebuildMaskComposite(doc);
            doc.hasMask = true;
            updateRevision(doc);
            updateMaskOverlay(doc);
          }
          polygonPoints = [];
        }
        return;
      }

      painting = true;
      lastPaintPoint = null;
      editHistory.push(doc);
      snapshotActiveMask(doc);

      canvas.setPointerCapture(event.pointerId);
      updateMaskPoint(event);
      return;
    }

    if (event.button !== 0) return;

    panning = true;
    lastPanPoint = { x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = handActive ? "grabbing" : "move";
  });

  canvas.addEventListener("pointerleave", () => {
    loupeCanvas.style.display = "none";
  });

  canvas.addEventListener("pointermove", (event) => {
    if (loupeActive) {
      const rect = canvas.getBoundingClientRect();
      const localX = event.clientX - rect.left;
      const localY = event.clientY - rect.top;

      if (rect.width > 0 && rect.height > 0 && localX >= 0 && localY >= 0 && localX <= rect.width && localY <= rect.height) {
        const frameRect = canvasFrame.getBoundingClientRect();
        const size = loupeCanvas.offsetWidth || 160;
        loupeCanvas.style.left = `${event.clientX - frameRect.left - size / 2}px`;
        loupeCanvas.style.top = `${event.clientY - frameRect.top - size / 2}px`;
        loupeCanvas.style.display = "block";

        const context = loupeCanvas.getContext("2d");
        if (context) {
          const sourceX = localX / rect.width * canvas.width;
          const sourceY = localY / rect.height * canvas.height;
          const sourceSize = Math.max(20, Math.min(canvas.width, canvas.height, loupeCanvas.width / 2));
          const sourceLeft = Math.max(0, Math.min(canvas.width - sourceSize, sourceX - sourceSize / 2));
          const sourceTop = Math.max(0, Math.min(canvas.height - sourceSize, sourceY - sourceSize / 2));

          context.clearRect(0, 0, loupeCanvas.width, loupeCanvas.height);
          context.save();
          context.beginPath();
          context.arc(loupeCanvas.width / 2, loupeCanvas.height / 2, loupeCanvas.width / 2 - 2, 0, Math.PI * 2);
          context.clip();
          context.drawImage(canvas, sourceLeft, sourceTop, sourceSize, sourceSize, 0, 0, loupeCanvas.width, loupeCanvas.height);
          context.restore();

          context.beginPath();
          context.arc(loupeCanvas.width / 2, loupeCanvas.height / 2, loupeCanvas.width / 2 - 2, 0, Math.PI * 2);
          context.strokeStyle = "rgba(255, 255, 255, 0.9)";
          context.lineWidth = 2;
          context.stroke();
        }
      } else {
        loupeCanvas.style.display = "none";
      }
    }

    const doc = activeDocument();
    if (!doc) return;

    if (event.pointerType === "touch") {
      const previous = touchPointers.get(event.pointerId);
      if (!previous) return;

      touchPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

      if (touchPointers.size >= 2) {
        event.preventDefault();

        const pinch = touchPinchMetrics();
        if (!pinch || pinchDistance <= 0) {
          pinchDistance = pinch?.distance || 0;
          return;
        }

        const oldZoom = doc.zoom;
        const distanceRatio = pinch.distance / pinchDistance;
        const nextZoom = clamp(oldZoom * distanceRatio, 0.25, 4);

        const frameRect = canvasFrame.getBoundingClientRect();
        const scrollRect = canvas.parentElement?.getBoundingClientRect();

        if (scrollRect) {
          const zoomRatio = nextZoom / oldZoom;
          const frameCenterX = frameRect.left + frameRect.width / 2;
          const frameCenterY = frameRect.top + frameRect.height / 2;
          const scrollCenterX = scrollRect.left + scrollRect.width / 2;
          const scrollCenterY = scrollRect.top + scrollRect.height / 2;
          const localX = pinch.center.x - frameCenterX;
          const localY = pinch.center.y - frameCenterY;

          doc.zoom = nextZoom;
          doc.panX = pinch.center.x - scrollCenterX - localX * zoomRatio;
          doc.panY = pinch.center.y - scrollCenterY - localY * zoomRatio;
        } else {
          doc.zoom = nextZoom;
        }

        pinchDistance = pinch.distance;
        panning = false;
        lastPanPoint = null;
        painting = false;
        updateControls();
        return;
      }

      if (brushActive && painting) {
        event.preventDefault();
        updateMaskPoint(event);
      } else if (panning && lastPanPoint) {
        event.preventDefault();
        const deltaX = event.clientX - lastPanPoint.x;
        const deltaY = event.clientY - lastPanPoint.y;
        updateCanvasPan(doc, deltaX, deltaY);
        lastPanPoint = { x: event.clientX, y: event.clientY };
      }
      return;
    }

    if (ellipseStart && brushActive && doc.maskTool === 'ellipse') {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const end = {
        x: (event.clientX - rect.left) / rect.width * doc.maskCanvas.width,
        y: (event.clientY - rect.top) / rect.height * doc.maskCanvas.height,
      };
      updateMaskOverlay(doc);
      const ctx = overlayCanvas.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.ellipse(
          (ellipseStart.x + end.x) / 2 * overlayCanvas.width / doc.maskCanvas.width,
          (ellipseStart.y + end.y) / 2 * overlayCanvas.height / doc.maskCanvas.height,
          Math.abs(end.x - ellipseStart.x) / 2 * overlayCanvas.width / doc.maskCanvas.width,
          Math.abs(end.y - ellipseStart.y) / 2 * overlayCanvas.height / doc.maskCanvas.height,
          0, 0, Math.PI * 2,
        );
        ctx.stroke();
        ctx.restore();
      }
      return;
    }

    if (painting && brushActive) {
      event.preventDefault();
      updateMaskPoint(event);
      return;
    }

    if (panning && lastPanPoint) {
      event.preventDefault();
      updateCanvasPan(doc, event.clientX - lastPanPoint.x, event.clientY - lastPanPoint.y);
      lastPanPoint = { x: event.clientX, y: event.clientY };
    }
  });

  function finishPainting(): void {
    if (!painting) return;

    painting = false;
    lastPaintPoint = null;

    const doc = activeDocument();

    if (doc) {
      snapshotActiveMask(doc);
      updateMaskOverlay(doc);
      scheduleRender(0);
      scheduleAutosave();
    }
  }

  canvas.addEventListener("pointerup", (event) => {
    touchPointers.delete(event.pointerId);
    const doc = activeDocument();
    const layer = activeMaskLayer();
    if (ellipseStart && doc && doc.maskTool === 'ellipse') {
      const rect = canvas.getBoundingClientRect();
      const end = {
        x: (event.clientX - rect.left) / rect.width * doc.maskCanvas.width,
        y: (event.clientY - rect.top) / rect.height * doc.maskCanvas.height,
      };
      if (layer) {
        editHistory.push(doc);
        snapshotActiveMask(doc);
        const ctx = layer.canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.fillStyle = doc.brushErase ? 'rgba(0,0,0,1)' : 'rgba(255,255,255,1)';
          ctx.globalCompositeOperation = doc.brushErase ? 'destination-out' : 'source-over';
          ctx.beginPath();
          ctx.ellipse(
            (ellipseStart.x + end.x) / 2,
            (ellipseStart.y + end.y) / 2,
            Math.abs(end.x - ellipseStart.x) / 2,
            Math.abs(end.y - ellipseStart.y) / 2,
            0, 0, Math.PI * 2,
          );
          ctx.fill();
          ctx.restore();
        }
        rebuildMaskComposite(doc);
        doc.hasMask = true;
        updateRevision(doc);
        updateMaskOverlay(doc);
      }
      ellipseStart = null;
    }
    if (touchPointers.size < 2 && doc) scheduleAutosave();
    finishPainting();
    if (event.pointerType !== "touch" || touchPointers.size === 0) finishPanning();
  });
  canvas.addEventListener("pointercancel", (event) => {
    touchPointers.delete(event.pointerId);
    resetTouchPinch();
    finishPainting();
    finishPanning();
  });
  canvas.addEventListener("lostpointercapture", () => {
    resetTouchPinch();
    finishPainting();
    finishPanning();
    loupeCanvas.style.display = "none";
  });

  canvas.addEventListener("wheel", (event) => {
    const doc = activeDocument();

    if (!doc) return;

    event.preventDefault();

    const previousZoom = doc.zoom;
    const nextZoom = clamp(
      doc.zoom * (event.deltaY < 0 ? 1.12 : 0.88),
      0.25,
      4
    );

    if (nextZoom === previousZoom) return;

    const ratio = nextZoom / previousZoom;
    doc.zoom = nextZoom;
    doc.panX *= ratio;
    doc.panY *= ratio;

    updateControls();
    updateRevision(doc);
  }, { passive: false });

  root.addEventListener("wheel", (event) => {
    const target = event.target as HTMLElement;
    const toolbarActions = target.closest<HTMLElement>(".ie-header-actions");

    if (!toolbarActions) return;

    const canScrollHorizontally = toolbarActions.scrollWidth > toolbarActions.clientWidth;
    if (!canScrollHorizontally) return;

    event.preventDefault();
    const wheelDelta = Math.abs(event.deltaX) > Math.abs(event.deltaY)
      ? event.deltaX
      : event.deltaY;
    toolbarActions.scrollLeft += wheelDelta;
  }, { passive: false });

  function resetEdits(): void {
    const doc = activeDocument();

    if (!doc) return;

    doc.filters = { ...DEFAULT_FILTERS };
    doc.crop = null;
    doc.rotation = 0;
    doc.flipX = false;
    doc.flipY = false;
    doc.zoom = 1;
    doc.panX = 0;
    doc.panY = 0;
    doc.straighten = 0;
    doc.tone = { shadows: 0, highlights: 0, blacks: 0, whites: 0, red: 0, green: 0, blue: 0 };
    doc.text = '';
    doc.textFont = 'Inter';
    doc.textColor = '#ffffff';
    doc.textOpacity = 100;
    doc.textStroke = 0;
    doc.textShadow = 0;
    doc.comparison = 'none';

    updateRevision(doc);
    updateControls();
  }

  function handleAction(action: string, actionButton?: HTMLButtonElement): void {
    const doc = activeDocument();

    switch (action) {
      case "toggle-fullscreen": {
        if (!document.fullscreenEnabled) {
          setStatus("Fullscreen is not supported by this browser");
          return;
        }

        if (document.fullscreenElement === root) {
          void document.exitFullscreen();
        } else {
          void root.requestFullscreen().catch(() => {
            setStatus("Could not enter fullscreen");
          });
        }
        return;
      }

      case "open":
        fileInput.value = "";
        fileInput.click();
        return;

      case "import-project":
        projectInput.click();
        return;

      case "save-project":
        if (doc) void saveProjectJson(doc);
        return;

      case "undo": {
        if (doc && editHistory.undo(doc)) {
          updateControls();
          updateRevision(doc);
          updateMaskOverlay(doc);
          setStatus("Undo");
        }
        return;

      }

      case "redo":
        if (doc && editHistory.redo(doc)) {
          updateControls();
          updateRevision(doc);
          updateMaskOverlay(doc);
          setStatus("Redo");
        }
        return;

      case "flush-all":
        if (window.confirm("Flush all open documents and permanently clear saved projects?")) {
          void flushAllDocuments();
        }
        return;

      case "delete-saved-project": {
        const id = savedProjects.value;
        if (!id) {
          setStatus("Choose a saved project to delete");
          return;
        }
        if (window.confirm("Delete the selected saved project?")) {
          void database.delete(id).then(() => {
            if (documents.has(id)) closeDocument(id);
            void refreshSavedProjects();
            setStatus("Saved project deleted");
          }).catch((error) => setStatus(error instanceof Error ? "Delete failed: " + error.message : "Delete failed"));
        }
        return;
      }

      case "share-project":
        void shareProject();
        return;

      case "export": {
        const dialog = root.querySelector<HTMLDialogElement>('[data-role="export-dialog"]');
        const dialogFormat = query<HTMLSelectElement>('[data-role="dialog-export-format"]');
        dialogFormat.value = fileFormat.value;
        if (typeof dialog?.showModal === 'function') dialog.showModal();
        else void exportImage();
        return;
      }

      case "close-export-dialog":
        root.querySelector<HTMLDialogElement>('[data-role="export-dialog"]')?.close();
        return;

      case "confirm-export": {
        const dialog = root.querySelector<HTMLDialogElement>('[data-role="export-dialog"]');
        const format = query<HTMLSelectElement>('[data-role="dialog-export-format"]').value;
        fileFormat.value = format;
        dialog?.close();
        void exportImage();
        return;
      }

      case "rotate-left":
        if (doc) {
          doc.rotation = normalizedRotation(doc.rotation - 90);
          resizeMaskCanvas(doc, true);
          updateRevision(doc);
          updateControls();
        }
        return;

      case "rotate-right":
        if (doc) {
          doc.rotation = normalizedRotation(doc.rotation + 90);
          resizeMaskCanvas(doc, true);
          updateRevision(doc);
          updateControls();
        }
        return;

      case "flip-x":
        if (doc) {
          doc.flipX = !doc.flipX;
          updateRevision(doc);
        }
        return;

      case "flip-y":
        if (doc) {
          doc.flipY = !doc.flipY;
          updateRevision(doc);
        }
        return;

      case "apply-crop":
        if (doc) {
          const crop = readCropInputs(root, doc);

          if (!crop) {
            setStatus("Invalid crop dimensions");
            return;
          }

          doc.crop = crop;
          resizeMaskCanvas(doc, true);
          updateRevision(doc);
          updateControls();
        }
        return;

      case "reset-crop":
        if (doc) {
          doc.crop = null;
          resizeMaskCanvas(doc, true);
          updateRevision(doc);
          updateControls();
        }
        return;

      case "toggle-brush":
        brushActive = !brushActive;

        if (!brushActive) {
          finishPainting();
        }

        updateControls();

        if (doc) updateMaskOverlay(doc);
        return;

      case "mask-tool-brush":
      case "mask-tool-gradient":
      case "mask-tool-ellipse":
      case "mask-tool-polygon":
        if (doc) {
          doc.maskTool = action === "mask-tool-gradient" ? "gradient" : action === "mask-tool-ellipse" ? "ellipse" : action === "mask-tool-polygon" ? "polygon" : "brush";
          brushActive = true;
          updateControls();
        }
        return;

      case "add-mask":
        if (doc) {
          const id = crypto.randomUUID();
          const canvas = document.createElement('canvas');
          canvas.width = doc.maskCanvas.width;
          canvas.height = doc.maskCanvas.height;
          doc.maskLayers.push({ id, name: `Mask ${doc.maskLayers.length + 1}`, enabled: true, inverted: false, feather: 0, canvas, history: [] });
          doc.activeMaskId = id;
          updateControls();
          updateRevision(doc);
        }
        return;

      case "remove-mask":
        if (doc && doc.maskLayers.length > 1) {
          doc.maskLayers = doc.maskLayers.filter((layer) => layer.id !== doc.activeMaskId);
          doc.activeMaskId = doc.maskLayers[0].id;
          rebuildMaskComposite(doc);
          updateControls();
          updateRevision(doc);
        }
        return;

      case "toggle-mask-erase":
        if (doc) {
          doc.brushErase = !doc.brushErase;
          updateControls();
          setStatus(doc.brushErase ? "Mask erase enabled" : "Mask paint enabled");
        }
        return;

      case "invert-mask":
        if (doc) {
          const layer = activeMaskLayer();
          if (layer) {
            snapshotActiveMask(doc);
            layer.inverted = !layer.inverted;
            rebuildMaskComposite(doc);
            updateRevision(doc);
            updateMaskOverlay(doc);
          }
        }
        return;

      case "undo-mask-stroke":
        if (doc) {
          const layer = activeMaskLayer();
          const previous = layer?.history.pop();
          if (layer && previous) {
            const ctx = layer.canvas.getContext('2d');
            ctx?.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
            ctx?.drawImage(previous, 0, 0);
            rebuildMaskComposite(doc);
            updateRevision(doc);
            updateMaskOverlay(doc);
          }
        }
        return;

      case "remove-background":
        if (doc) {
          const layer = activeMaskLayer();
          if (layer) {
            snapshotActiveMask(doc);
            const ctx = layer.canvas.getContext('2d');
            if (ctx) {
              ctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
              ctx.globalCompositeOperation = 'source-over';
              ctx.drawImage(doc.bitmap, 0, 0, layer.canvas.width, layer.canvas.height);
              const pixels = ctx.getImageData(0, 0, layer.canvas.width, layer.canvas.height);
              for (let i = 0; i < pixels.data.length; i += 4) {
                const luminance = (pixels.data[i] + pixels.data[i + 1] + pixels.data[i + 2]) / 3;
                pixels.data[i + 3] = luminance < 238 ? 255 : 0;
              }
              ctx.putImageData(pixels, 0, 0);
            }
            rebuildMaskComposite(doc);
            updateRevision(doc);
            updateMaskOverlay(doc);
            setStatus("Browser-assisted background estimate applied");
          }
        }
        return;

      case "clear-mask":
        if (doc) {
          const layer = activeMaskLayer();
          if (layer) {
            editHistory.push(doc);
            snapshotActiveMask(doc);
            const ctx = layer.canvas.getContext("2d");
            ctx?.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
            rebuildMaskComposite(doc);
            doc.hasMask = doc.maskLayers.some((item) => {
              const itemContext = item.canvas.getContext('2d');
              if (!item.enabled || !itemContext) return false;
              const pixels = itemContext.getImageData(0, 0, item.canvas.width, item.canvas.height).data;
              for (let index = 3; index < pixels.length; index += 4) if (pixels[index] > 0) return true;
              return false;
            });
            updateRevision(doc);
            updateMaskOverlay(doc);
            setStatus("Active mask cleared");
          }
        }
        return;

      case "add-adjustment":
        if (doc) {
          const layer = {
            id: crypto.randomUUID(),
            name: "Adjustment " + (doc.adjustmentLayers.length + 1),
            enabled: true,
            filters: { ...DEFAULT_FILTERS },
          };
          doc.adjustmentLayers.push(layer);
          selectedAdjustmentId = layer.id;
          renderAdjustmentList(doc);
          updateRevision(doc);
          setStatus("Adjustment layer added");
        }
        return;

      case "zoom-50":
      case "zoom-100":
      case "zoom-200":
        if (doc) {
          doc.zoom = action === "zoom-50" ? 0.5 : action === "zoom-100" ? 1 : 2;
          doc.panX = 0;
          doc.panY = 0;
          updateControls();
          updateRevision(doc);
          setStatus("Zoom " + Math.round(doc.zoom * 100) + " percent");
        }
        return;

      case "toggle-hand":
        handActive = !handActive;
        brushActive = false;
        loupeActive = false;
        loupeCanvas.style.display = "none";
        canvas.style.cursor = handActive ? "grab" : "default";
        setStatus(handActive ? "Hand tool enabled" : "Hand tool disabled");
        updateControls();
        root.querySelector<HTMLButtonElement>('[data-action="toggle-hand"]')?.classList.toggle('active', handActive);
        return;

      case "toggle-loupe":
        loupeActive = !loupeActive;
        handActive = false;
        brushActive = false;
        loupeCanvas.style.display = loupeActive ? "block" : "none";
        canvas.style.cursor = loupeActive ? "crosshair" : "default";
        setStatus(loupeActive ? "Loupe tool enabled" : "Loupe tool disabled");
        updateControls();
        root.querySelector<HTMLButtonElement>('[data-action="toggle-loupe"]')?.classList.toggle('active', loupeActive);
        return;

      case "fit":
        if (doc) {
          doc.zoom = 1;
          doc.panX = 0;
          doc.panY = 0;
          updateControls();
          scheduleRender(0);
          scheduleAutosave();
          setStatus("Image fit to workspace");
        }
        return;

      case "reset":
        resetEdits();
        return;

      case "close":
        if (doc) {
          closeDocument(doc.id);
        }
        return;

      case "apply-preset":
        if (doc) {
          const preset = query<HTMLSelectElement>('[data-role="preset-select"]').value;
          const presets: Record<string, Partial<FilterState>> = {
            vintage: { brightness: -8, contrast: 12, saturation: -18, temperature: 18, vignette: 32 },
            portrait: { brightness: 8, contrast: 6, saturation: -6, exposure: 4, vignette: 8 },
            vivid: { contrast: 18, saturation: 35, exposure: 5 },
            monochrome: { saturation: -100, contrast: 12 },
            warm: { temperature: 35, saturation: 8, brightness: 3 },
            cool: { temperature: -35, saturation: 4, contrast: 6 },
            none: {},
          };
          doc.filters = { ...DEFAULT_FILTERS, ...presets[preset] };
          updateRevision(doc); updateControls();
          setStatus(preset === 'none' ? 'Custom preset active' : preset[0].toUpperCase() + preset.slice(1) + ' preset applied');
        }
        return;

      case "reset-preset":
        if (doc) { doc.filters = { ...DEFAULT_FILTERS }; updateRevision(doc); updateControls(); }
        return;

      case "apply-crop-preset":
        if (doc) {
          const preset = query<HTMLSelectElement>('[data-role="crop-preset"]').value;
          if (preset === 'free') {
            setStatus('Free crop ratio selected');
            return;
          }

          const [targetWidth, targetHeight] = preset.split(':').map(Number);
          const base = doc.crop || { x: 0, y: 0, width: doc.width, height: doc.height };
          const rotation = normalizedRotation(doc.rotation);
          const swapped = rotation === 90 || rotation === 270;
          const sourceTargetWidth = swapped ? targetHeight : targetWidth;
          const sourceTargetHeight = swapped ? targetWidth : targetHeight;

          let width = base.width;
          let height = base.height;
          if (base.width / base.height > sourceTargetWidth / sourceTargetHeight) {
            width = Math.round(base.height * sourceTargetWidth / sourceTargetHeight);
          } else {
            height = Math.round(base.width * sourceTargetHeight / sourceTargetWidth);
          }

          width = clamp(width, 1, base.width);
          height = clamp(height, 1, base.height);
          doc.crop = {
            x: clamp(base.x + Math.round((base.width - width) / 2), 0, doc.width - width),
            y: clamp(base.y + Math.round((base.height - height) / 2), 0, doc.height - height),
            width,
            height,
          };
          resizeMaskCanvas(doc, true);
          updateRevision(doc);
          updateControls();
          setStatus('Crop ratio applied: ' + preset);
        }
        return;

      case "toggle-left-sidebar":
      case "toggle-right-sidebar": {
        const side = action === "toggle-left-sidebar" ? "left" : "right";
        const layout = root.querySelector<HTMLElement>(".ie-layout");
        const sidebar = root.querySelector<HTMLElement>(`.ie-sidebar.${side}`);
        if (!layout || !sidebar) return;

        if (window.matchMedia("(max-width: 768px)").matches) {
          layout.classList.remove("mobile-tab-left", "mobile-tab-right");
          layout.classList.add("mobile-tab-none");
          root.querySelectorAll<HTMLElement>(".ie-mobile-sidebar-tabs [role='tab']").forEach((tab) => {
            tab.classList.remove("active");
            tab.setAttribute("aria-selected", "false");
          });
          setStatus(`${side === "left" ? "Tools" : "Adjustments"} panel closed`);
          return;
        }

        const collapsed = sidebar.classList.toggle("collapsed");
        layout.classList.toggle(`${side}-sidebar-collapsed`, collapsed);

        const toggle = root.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
        if (toggle) {
          toggle.setAttribute("aria-expanded", String(!collapsed));
          toggle.setAttribute("aria-label", `${collapsed ? "Maximize" : "Minimize"} ${side} sidebar`);
          toggle.textContent = side === "left" ? (collapsed ? "›" : "‹") : (collapsed ? "‹" : "›");
        }
        setStatus(`${side === "left" ? "Left" : "Right"} sidebar ${collapsed ? "minimized" : "expanded"}`);
        return;
      }

      case "select-sidebar-panel": {
        const selectedPanel = actionButton?.dataset.panel;
        if (!selectedPanel) return;
        const selectedLabel = selectImageStudioPanel(root, selectedPanel);
        if (selectedLabel) setStatus(`${selectedLabel} tools selected`);
        refreshCropOverlay();
        requestAnimationFrame(refreshCropOverlay);
        return;
      }

      case "mobile-sidebar-tab-left":
      case "mobile-sidebar-tab-right": {
        const side = action === "mobile-sidebar-tab-left" ? "left" : "right";
        const layout = root.querySelector<HTMLElement>(".ie-layout");
        if (!layout) return;

        layout.classList.remove("mobile-tab-left", "mobile-tab-right", "mobile-tab-none");
        layout.classList.add(`mobile-tab-${side}`);

        root.querySelectorAll<HTMLElement>(".ie-mobile-sidebar-tabs [role='tab']").forEach((tab) => {
          const selected = tab.dataset.action === `mobile-sidebar-tab-${side}`;
          tab.classList.toggle("active", selected);
          tab.setAttribute("aria-selected", String(selected));
        });

        setStatus(`${side === "left" ? "Tools" : "Adjustments"} panel selected`);
        return;
      }
    }
  }

  root.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const button = target.closest<HTMLButtonElement>("button[data-action]");
    if (!button) return;

    if (button.dataset.action === "reset-filter") {
      const doc = activeDocument();
      const key = button.dataset.filterKey as keyof FilterState | undefined;
      if (!doc || !key) return;

      const selected = doc.adjustmentLayers.find((layer) => layer.id === selectedAdjustmentId);
      if (selected) selected.filters[key] = 0;
      else doc.filters[key] = 0;

      updateRevision(doc);
      updateControls();
      setStatus((selected ? selected.name : "Base adjustments") + " · " + key + " reset");
      return;
    }

    handleAction(button.dataset.action || "", button);
  });

  filterControls.addEventListener("input", (event) => {
    const target = event.target as HTMLInputElement;
    if (!target.matches("[data-filter]")) return;

    const doc = activeDocument();
    if (!doc) return;

    const key = target.dataset.filter as keyof FilterState;
    const value = Number(target.value);
    const selected = doc.adjustmentLayers.find((layer) => layer.id === selectedAdjustmentId);

    if (selected) selected.filters[key] = value;
    else doc.filters[key] = value;

    const valueLabel = root.querySelector<HTMLElement>(
      '[data-filter-value="' + key + '"]'
    );
    if (valueLabel) valueLabel.textContent = String(value);

    const reset = root.querySelector<HTMLButtonElement>(
      'button[data-action="reset-filter"][data-filter-key="' + key + '"]'
    );
    if (reset) reset.disabled = Number(value) === 0;

    updateRevision(doc);
  });

  window.addEventListener("keydown", (event) => {
    const modifier = event.ctrlKey || event.metaKey;
    if (!modifier) {
      if (event.key.toLowerCase() === 'v') { brushActive = true; handActive = false; loupeActive = false; updateControls(); }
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

  fileInput.addEventListener("change", () => {
    if (fileInput.files?.length) {
      void openImageFiles(fileInput.files);
    }

    fileInput.value = "";
  });

  projectInput.addEventListener("change", () => {
    const file = projectInput.files?.[0];

    if (file) {
      void importProjectJson(file);
    }

    projectInput.value = "";
  });

  savedProjects.addEventListener("change", () => {
    const id = savedProjects.value;

    if (id) {
      void loadStoredProject(id);
    }

    savedProjects.value = "";
  });

  const landingFileInput = query<HTMLInputElement>('[data-role="landing-file-input"]');

  landingFileInput.addEventListener("change", () => {
    if (landingFileInput.files?.length) {
      void openImageFiles(landingFileInput.files);
    }
    landingFileInput.value = "";
  });

  emptyState.addEventListener("dragenter", (event) => {
    event.preventDefault();
  });

  emptyState.addEventListener("dragover", (event) => {
    event.preventDefault();
    emptyState.classList.add("is-drag-over");
  });

  emptyState.addEventListener("dragleave", () => {
    emptyState.classList.remove("is-drag-over");
  });

  emptyState.addEventListener("drop", (event) => {
    event.preventDefault();
    emptyState.classList.remove("is-drag-over");
    if (event.dataTransfer?.files.length) {
      void openImageFiles(event.dataTransfer.files);
    }
  });

  window.addEventListener("paste", (event) => {
    if (activeDocument()) return;
    const files = Array.from(event.clipboardData?.files || [])
      .filter((file) => file.type.startsWith("image/"));
    if (files.length) void openImageFiles(files);
  });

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
    const layer = activeMaskLayer();
    if (!doc || !layer) return;
    layer.feather = clamp(Number((event.target as HTMLInputElement).value), 0, 100);
    query<HTMLElement>('[data-role="mask-feather-value"]').textContent = layer.feather + ' px';
    rebuildMaskComposite(doc);
    updateRevision(doc);
  });

  query<HTMLInputElement>('[data-role="mask-enabled"]').addEventListener(
    "input",
    (event) => {
      const doc = activeDocument();

      if (!doc) return;

      doc.maskEnabled = (event.target as HTMLInputElement).checked;

      updateRevision(doc);
    }
  );

  query<HTMLInputElement>('[data-role="text"]').addEventListener(
    "input",
    (event) => {
      const doc = activeDocument();

      if (!doc) return;

      doc.text = (event.target as HTMLInputElement).value;

      updateRevision(doc);
    }
  );

  query<HTMLSelectElement>('[data-role="text-font"]').addEventListener("change", (event) => {
    const doc = activeDocument(); if (!doc) return;
    doc.textFont = (event.target as HTMLSelectElement).value;
    updateRevision(doc);
  });

  query<HTMLInputElement>('[data-role="text-color"]').addEventListener("input", (event) => {
    const doc = activeDocument(); if (!doc) return;
    doc.textColor = (event.target as HTMLInputElement).value;
    updateRevision(doc);
  });

  for (const [role, property] of [
    ['text-opacity', 'textOpacity'],
    ['text-stroke', 'textStroke'],
    ['text-shadow', 'textShadow'],
  ] as const) {
    query<HTMLInputElement>(`[data-role="${role}"]`).addEventListener("input", (event) => {
      const doc = activeDocument(); if (!doc) return;
      doc[property] = Number((event.target as HTMLInputElement).value);
      updateRevision(doc);
    });
  }

  query<HTMLInputElement>('[data-role="quality"]').addEventListener(
    "input",
    (event) => {
      const value = Number((event.target as HTMLInputElement).value);

      query<HTMLElement>('[data-role="quality-value"]').textContent =
        value + "%";
    }
  );

  query<HTMLInputElement>('[data-role="zoom"]').addEventListener("input", (event) => {
    const doc = activeDocument();
    if (!doc) return;

    doc.zoom = clamp(Number((event.target as HTMLInputElement).value) / 100, 0.25, 4);
    doc.panX = 0;
    doc.panY = 0;

    query<HTMLElement>('[data-role="zoom-value"]').textContent =
      Math.round(doc.zoom * 100) + "%";

    applyCanvasTransformExternal(doc, canvas, overlayCanvas, canvasFrame, canvasScroll);
    refreshCropOverlay();
    updateRevision(doc);
  });

  if (typeof ResizeObserver !== "undefined") {
    const viewportResizeObserver = new ResizeObserver(() => {
      const doc = activeDocument();
      if (doc) {
        applyCanvasTransformExternal(doc, canvas, overlayCanvas, canvasFrame, canvasScroll);
        refreshCropOverlay();
      }
    });
    viewportResizeObserver.observe(canvasScroll);
  }

  async function restoreRecentProjects(): Promise<void> {
    await refreshSavedProjects();

    const rememberedId = getRememberedActiveProject();
    if (!rememberedId) return;

    try {
      const record = await database.get(rememberedId);
      if (!record) {
        rememberActiveProject(null);
        return;
      }
      await loadStoredProject(rememberedId);
    } catch {
      rememberActiveProject(null);
    }
  }

  function dispose(): void {
       window.clearTimeout(renderTimer);
    window.clearTimeout(autosaveTimer);

    if (animationFrame) {
      cancelAnimationFrame(animationFrame);
    }

    if (activeJob) {
      renderer.cancel(activeJob);
    }

    for ( const doc of documents.values()) {
                     doc.bitmap.close();
    }

    documents.clear();
    bitmapCache.clear();
    renderer.dispose();
  }

  /*
   * Allows the caller to cleanly dispose of the worker and document bitmaps
   * when removing this editor from the page.
   */
  Object.defineProperty(root, "dispose", {
    value: dispose,
    configurable: true,
  });

  refreshRendererStatus();

  void refreshSavedProjects();
  if (pendingUpload) {
    void openImageFiles([pendingUpload.file]);
  } else {
    void restoreRecentProjects();
  }

  return root;
}


export default createImageEditorPage