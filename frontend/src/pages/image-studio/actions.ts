import { DEFAULT_FILTERS, type EditorDocument, type FilterState } from './types';
import type { EditHistory } from './history';
import type { ProjectDatabase } from './storage';
import type { CanvasInteractionState } from './canvas-interactions';
import { clamp, normalizedRotation } from './renderer-geometry';
import { readCropInputs, resizeMaskCanvas } from './document';
import { activeMaskLayer, hasVisibleMask, rebuildMaskComposite, snapshotMaskLayer } from './masks';
import { selectImageStudioPanel } from './dom';

export interface ImageStudioActionContext {
  root: HTMLDivElement;
  canvas: HTMLCanvasElement;
  loupeCanvas: HTMLCanvasElement;
  fileInput: HTMLInputElement;
  projectInput: HTMLInputElement;
  fileFormat: HTMLSelectElement;
  savedProjects: HTMLSelectElement;
  database: ProjectDatabase;
  documents: Map<string, EditorDocument>;
  editHistory: EditHistory;
  interactionState: CanvasInteractionState;
  activeDocument: () => EditorDocument | null;
  setSelectedAdjustmentId: (id: string | null) => void;
  setStatus: (message: string) => void;
  updateControls: () => void;
  updateRevision: (doc: EditorDocument) => void;
  updateMaskOverlay: (doc: EditorDocument) => void;
  finishPainting: () => void;
  scheduleRender: (delay?: number) => void;
  scheduleAutosave: () => void;
  flushAllDocuments: () => Promise<void>;
  shareProject: () => Promise<void>;
  exportImage: () => Promise<void>;
  saveProjectJson: (doc: EditorDocument) => Promise<void>;
  closeDocument: (id: string) => void;
  refreshSavedProjects: () => Promise<void>;
  renderAdjustmentList: (doc: EditorDocument) => void;
  refreshCropOverlay: () => void;
}

export function createImageStudioActions(context: ImageStudioActionContext) {
  const {
    root, canvas, loupeCanvas, fileInput, projectInput, fileFormat, savedProjects,
    database, documents, editHistory, interactionState, activeDocument,
    setSelectedAdjustmentId, setStatus, updateControls, updateRevision,
    updateMaskOverlay, finishPainting, scheduleRender, scheduleAutosave,
    flushAllDocuments, shareProject, exportImage, saveProjectJson,
    closeDocument, refreshSavedProjects, renderAdjustmentList, refreshCropOverlay,
  } = context;

  const query = <T extends HTMLElement>(selector: string): T => {
    const element = root.querySelector<T>(selector);
    if (!element) throw new Error('Missing editor element: ' + selector);
    return element;
  };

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
      case 'toggle-fullscreen':
        if (!document.fullscreenEnabled) { setStatus('Fullscreen is not supported by this browser'); return; }
        if (document.fullscreenElement === root) void document.exitFullscreen();
        else void root.requestFullscreen().catch(() => setStatus('Could not enter fullscreen'));
        return;
      case 'open': fileInput.value = ''; fileInput.click(); return;
      case 'import-project': projectInput.click(); return;
      case 'save-project': if (doc) void saveProjectJson(doc); return;
      case 'undo':
      case 'redo': {
        const changed = doc && (action === 'undo' ? editHistory.undo(doc) : editHistory.redo(doc));
        if (doc && changed) {
          updateControls();
          updateRevision(doc);
          updateMaskOverlay(doc);
          setStatus(action === 'undo' ? 'Undo' : 'Redo');
        }
        return;
      }
      case 'flush-all':
        if (window.confirm('Flush all open documents and permanently clear saved projects?')) void flushAllDocuments();
        return;
      case 'delete-saved-project': {
        const id = savedProjects.value;
        if (!id) { setStatus('Choose a saved project to delete'); return; }
        if (window.confirm('Delete the selected saved project?')) {
          void database.delete(id).then(() => {
            if (documents.has(id)) closeDocument(id);
            void refreshSavedProjects();
            setStatus('Saved project deleted');
          }).catch((error) => setStatus(error instanceof Error ? 'Delete failed: ' + error.message : 'Delete failed'));
        }
        return;
      }
      case 'share-project': void shareProject(); return;
      case 'export': {
        const dialog = root.querySelector<HTMLDialogElement>('[data-role="export-dialog"]');
        query<HTMLSelectElement>('[data-role="dialog-export-format"]').value = fileFormat.value;
        if (typeof dialog?.showModal === 'function') dialog.showModal(); else void exportImage();
        return;
      }
      case 'close-export-dialog': root.querySelector<HTMLDialogElement>('[data-role="export-dialog"]')?.close(); return;
      case 'confirm-export': {
        const dialog = root.querySelector<HTMLDialogElement>('[data-role="export-dialog"]');
        fileFormat.value = query<HTMLSelectElement>('[data-role="dialog-export-format"]').value;
        dialog?.close();
        void exportImage();
        return;
      }
      case 'rotate-left':
      case 'rotate-right':
        if (doc) {
          doc.rotation = normalizedRotation(doc.rotation + (action === 'rotate-left' ? -90 : 90));
          resizeMaskCanvas(doc, true);
          updateRevision(doc);
          updateControls();
        }
        return;
      case 'flip-x':
      case 'flip-y':
        if (doc) {
          if (action === 'flip-x') doc.flipX = !doc.flipX; else doc.flipY = !doc.flipY;
          updateRevision(doc);
        }
        return;
      case 'apply-crop':
        if (doc) {
          const crop = readCropInputs(root, doc);
          if (!crop) { setStatus('Invalid crop dimensions'); return; }
          doc.crop = crop;
          resizeMaskCanvas(doc, true);
          updateRevision(doc);
          updateControls();
        }
        return;
      case 'reset-crop':
        if (doc) { doc.crop = null; resizeMaskCanvas(doc, true); updateRevision(doc); updateControls(); }
        return;
      case 'toggle-brush':
        interactionState.brushActive = !interactionState.brushActive;
        if (!interactionState.brushActive) finishPainting();
        updateControls();
        if (doc) updateMaskOverlay(doc);
        return;
      case 'mask-tool-brush':
      case 'mask-tool-gradient':
      case 'mask-tool-ellipse':
      case 'mask-tool-polygon':
        if (doc) {
          doc.maskTool = action === 'mask-tool-gradient' ? 'gradient' : action === 'mask-tool-ellipse' ? 'ellipse' : action === 'mask-tool-polygon' ? 'polygon' : 'brush';
          interactionState.brushActive = true;
          updateControls();
        }
        return;
      case 'add-mask':
        if (doc) {
          const id = crypto.randomUUID();
          const maskCanvas = document.createElement('canvas');
          maskCanvas.width = doc.maskCanvas.width;
          maskCanvas.height = doc.maskCanvas.height;
          doc.maskLayers.push({ id, name: `Mask ${doc.maskLayers.length + 1}`, enabled: true, inverted: false, feather: 0, canvas: maskCanvas, history: [] });
          doc.activeMaskId = id;
          updateControls();
          updateRevision(doc);
        }
        return;
      case 'remove-mask':
        if (doc && doc.maskLayers.length > 1) {
          doc.maskLayers = doc.maskLayers.filter((layer) => layer.id !== doc.activeMaskId);
          doc.activeMaskId = doc.maskLayers[0].id;
          rebuildMaskComposite(doc);
          updateControls();
          updateRevision(doc);
        }
        return;
      case 'toggle-mask-erase':
        if (doc) { doc.brushErase = !doc.brushErase; updateControls(); setStatus(doc.brushErase ? 'Mask erase enabled' : 'Mask paint enabled'); }
        return;
      case 'invert-mask':
        if (doc) {
          const layer = activeMaskLayer(doc);
          if (layer) { snapshotMaskLayer(layer); layer.inverted = !layer.inverted; rebuildMaskComposite(doc); updateRevision(doc); updateMaskOverlay(doc); }
        }
        return;
      case 'undo-mask-stroke':
        if (doc) {
          const layer = activeMaskLayer(doc);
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
      case 'remove-background':
        if (doc) {
          const layer = activeMaskLayer(doc);
          if (layer) {
            snapshotMaskLayer(layer);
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
            setStatus('Browser-assisted background estimate applied');
          }
        }
        return;
      case 'clear-mask':
        if (doc) {
          const layer = activeMaskLayer(doc);
          if (layer) {
            editHistory.push(doc);
            snapshotMaskLayer(layer);
            layer.canvas.getContext('2d')?.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
            rebuildMaskComposite(doc);
            doc.hasMask = hasVisibleMask(doc);
            updateRevision(doc);
            updateMaskOverlay(doc);
            setStatus('Active mask cleared');
          }
        }
        return;
      case 'add-adjustment':
        if (doc) {
          const layer = { id: crypto.randomUUID(), name: 'Adjustment ' + (doc.adjustmentLayers.length + 1), enabled: true, filters: { ...DEFAULT_FILTERS } };
          doc.adjustmentLayers.push(layer);
          setSelectedAdjustmentId(layer.id);
          renderAdjustmentList(doc);
          updateRevision(doc);
          setStatus('Adjustment layer added');
        }
        return;
      case 'zoom-50':
      case 'zoom-100':
      case 'zoom-200':
        if (doc) {
          doc.zoom = action === 'zoom-50' ? 0.5 : action === 'zoom-100' ? 1 : 2;
          doc.panX = 0; doc.panY = 0;
          updateControls(); updateRevision(doc);
          setStatus('Zoom ' + Math.round(doc.zoom * 100) + ' percent');
        }
        return;
      case 'toggle-hand':
        interactionState.handActive = !interactionState.handActive;
        interactionState.brushActive = false;
        interactionState.loupeActive = false;
        loupeCanvas.style.display = 'none';
        canvas.style.cursor = interactionState.handActive ? 'grab' : 'default';
        setStatus(interactionState.handActive ? 'Hand tool enabled' : 'Hand tool disabled');
        updateControls();
        root.querySelector<HTMLButtonElement>('[data-action="toggle-hand"]')?.classList.toggle('active', interactionState.handActive);
        return;
      case 'toggle-loupe':
        interactionState.loupeActive = !interactionState.loupeActive;
        interactionState.handActive = false;
        interactionState.brushActive = false;
        loupeCanvas.style.display = interactionState.loupeActive ? 'block' : 'none';
        canvas.style.cursor = interactionState.loupeActive ? 'crosshair' : 'default';
        setStatus(interactionState.loupeActive ? 'Loupe tool enabled' : 'Loupe tool disabled');
        updateControls();
        root.querySelector<HTMLButtonElement>('[data-action="toggle-loupe"]')?.classList.toggle('active', interactionState.loupeActive);
        return;
      case 'fit':
        if (doc) { doc.zoom = 1; doc.panX = 0; doc.panY = 0; updateControls(); scheduleRender(0); scheduleAutosave(); setStatus('Image fit to workspace'); }
        return;
      case 'reset': resetEdits(); return;
      case 'close': if (doc) closeDocument(doc.id); return;
      case 'apply-preset':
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
      case 'reset-preset': if (doc) { doc.filters = { ...DEFAULT_FILTERS }; updateRevision(doc); updateControls(); } return;
      case 'apply-crop-preset':
        if (doc) {
          const preset = query<HTMLSelectElement>('[data-role="crop-preset"]').value;
          if (preset === 'free') { setStatus('Free crop ratio selected'); return; }
          const [targetWidth, targetHeight] = preset.split(':').map(Number);
          const base = doc.crop || { x: 0, y: 0, width: doc.width, height: doc.height };
          const swapped = [90, 270].includes(normalizedRotation(doc.rotation));
          const sourceTargetWidth = swapped ? targetHeight : targetWidth;
          const sourceTargetHeight = swapped ? targetWidth : targetHeight;
          let width = base.width;
          let height = base.height;
          if (base.width / base.height > sourceTargetWidth / sourceTargetHeight) width = Math.round(base.height * sourceTargetWidth / sourceTargetHeight);
          else height = Math.round(base.width * sourceTargetHeight / sourceTargetWidth);
          width = clamp(width, 1, base.width);
          height = clamp(height, 1, base.height);
          doc.crop = {
            x: clamp(base.x + Math.round((base.width - width) / 2), 0, doc.width - width),
            y: clamp(base.y + Math.round((base.height - height) / 2), 0, doc.height - height),
            width, height,
          };
          resizeMaskCanvas(doc, true);
          updateRevision(doc); updateControls();
          setStatus('Crop ratio applied: ' + preset);
        }
        return;
      case 'toggle-left-sidebar':
      case 'toggle-right-sidebar': {
        const side = action === 'toggle-left-sidebar' ? 'left' : 'right';
        const layout = root.querySelector<HTMLElement>('.ie-layout');
        const sidebar = root.querySelector<HTMLElement>(`.ie-sidebar.${side}`);
        if (!layout || !sidebar) return;
        if (window.matchMedia('(max-width: 768px)').matches) {
          layout.classList.remove('mobile-tab-left', 'mobile-tab-right');
          layout.classList.add('mobile-tab-none');
          root.querySelectorAll<HTMLElement>('.ie-mobile-sidebar-tabs [role="tab"]').forEach((tab) => { tab.classList.remove('active'); tab.setAttribute('aria-selected', 'false'); });
          setStatus(`${side === 'left' ? 'Tools' : 'Adjustments'} panel closed`);
          return;
        }
        const collapsed = sidebar.classList.toggle('collapsed');
        layout.classList.toggle(`${side}-sidebar-collapsed`, collapsed);
        const toggle = root.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
        if (toggle) {
          toggle.setAttribute('aria-expanded', String(!collapsed));
          toggle.setAttribute('aria-label', `${collapsed ? 'Maximize' : 'Minimize'} ${side} sidebar`);
          toggle.textContent = side === 'left' ? (collapsed ? '›' : '‹') : (collapsed ? '‹' : '›');
        }
        setStatus(`${side === 'left' ? 'Left' : 'Right'} sidebar ${collapsed ? 'minimized' : 'expanded'}`);
        return;
      }
      case 'select-sidebar-panel': {
        const selectedPanel = actionButton?.dataset.panel;
        if (!selectedPanel) return;
        const selectedLabel = selectImageStudioPanel(root, selectedPanel);
        if (selectedLabel) setStatus(`${selectedLabel} tools selected`);
        refreshCropOverlay();
        requestAnimationFrame(refreshCropOverlay);
        return;
      }
      case 'mobile-sidebar-tab-left':
      case 'mobile-sidebar-tab-right': {
        const side = action === 'mobile-sidebar-tab-left' ? 'left' : 'right';
        const layout = root.querySelector<HTMLElement>('.ie-layout');
        if (!layout) return;
        layout.classList.remove('mobile-tab-left', 'mobile-tab-right', 'mobile-tab-none');
        layout.classList.add(`mobile-tab-${side}`);
        root.querySelectorAll<HTMLElement>('.ie-mobile-sidebar-tabs [role="tab"]').forEach((tab) => {
          const selected = tab.dataset.action === `mobile-sidebar-tab-${side}`;
          tab.classList.toggle('active', selected);
          tab.setAttribute('aria-selected', String(selected));
        });
        setStatus(`${side === 'left' ? 'Tools' : 'Adjustments'} panel selected`);
        return;
      }
    }
  }

  return { handleAction };
}
