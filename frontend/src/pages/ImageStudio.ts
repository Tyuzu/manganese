import '../../css/imagestudio.css';
import { consumePendingMediaUpload } from './upload-handoff';
import { globalToast } from '../components/ui/notifications';

import {
  type EditorDocument,
} from './image-studio/types';
import { BitmapCache } from './image-studio/bitmap-cache';
import { WorkerRenderer } from './image-studio/worker-renderer';
import { ProjectDatabase } from './image-studio/storage';
import { buildFilterControls, buildImageStudioShell } from './image-studio/dom';
import {
  resizeMaskCanvas,
} from './image-studio/document';
import {
  exportProjectJson as saveProjectJson,
} from './image-studio/project';
import { EditHistory } from './image-studio/history';
import {
  updateMaskOverlay as updateMaskOverlayExternal,
} from './image-studio/presentation';
import { createCropOverlay } from './image-studio/crop-overlay';
import { createImageStudioControls } from './image-studio/controls';
import { createCanvasInteractionState, createCanvasInteractions } from './image-studio/canvas-interactions';
import { createImageStudioActions } from './image-studio/actions';
import { bindImageStudioEvents } from './image-studio/events';
import { createPreviewController } from './image-studio/preview-controller';
import { createImageStudioSession } from './image-studio/session-controller';

export function createImageEditorPage(): HTMLDivElement {
  const pendingUpload = consumePendingMediaUpload('/images');
  const root = buildImageStudioShell();

  let renderer = new WorkerRenderer();
  const database = new ProjectDatabase();
  const bitmapCache = new BitmapCache(8);
  const editHistory = new EditHistory();

  const documents = new Map<string, EditorDocument>();

  let activeId: string | null = null;
  const interactionState = createCanvasInteractionState();
  let selectedAdjustmentId: string | null = null;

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

  const previewController = createPreviewController({
    activeDocument,
    renderer: () => renderer,
    bitmapCache,
    canvas,
    canvasContext,
    overlayCanvas,
    canvasFrame,
    canvasScroll,
    setStatus,
    setLoading,
  });
  const scheduleRender = previewController.schedule;

  let controls!: ReturnType<typeof createImageStudioControls>;
  const session = createImageStudioSession({
    root,
    canvas,
    overlayCanvas,
    fileFormat,
    savedProjects,
    database,
    bitmapCache,
    documents,
    interactionState,
    previewController,
    activeDocument,
    activeId: () => activeId,
    setActiveId: (id) => { activeId = id; },
    getRenderer: () => renderer,
    setRenderer: (next) => { renderer = next; },
    createWorkerRenderer: () => new WorkerRenderer(),
    setLoading,
    setStatus,
    renderTabs: () => controls.renderTabs(),
    updateControls: () => controls.updateControls(),
    scheduleRender,
    query,
  });
  const {
    closeDocument, flushAllDocuments, scheduleAutosave,
    refreshSavedProjects, openImageFiles, loadStoredProject,
    activateDocument, shareProject, importProjectJson, exportImage, restoreRecentProjects,
  } = session;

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
      setStatus('Crop applied');
    },
  });

  const refreshCropOverlay = (): void => {
    cropOverlay.refresh();
  };

  controls = createImageStudioControls({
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
    activeId: () => activeId,
    selectedAdjustmentId: () => selectedAdjustmentId,
    setSelectedAdjustmentId: (id) => { selectedAdjustmentId = id; },
    activateDocument,
    closeDocument,
    updateRevision,
    refreshCropOverlay,
  });
  const { renderTabs, renderAdjustmentList, updateControls } = controls;

  function updateRevision(doc: EditorDocument): void {
    doc.revision++;
    scheduleRender(45);
    scheduleAutosave();
    renderTabs();
  }

  // closeDocument(), refreshRendererStatus(), and flushAllDocuments() are provided by session.

  function updateMaskOverlay(doc: EditorDocument): void {
    updateMaskOverlayExternal(doc, interactionState.brushActive, canvas, overlayCanvas);
  }

  const canvasInteractions = createCanvasInteractions({
    canvas,
    overlayCanvas,
    loupeCanvas,
    canvasFrame,
    state: interactionState,
    editHistory,
    activeDocument,
    updateControls,
    updateRevision,
    updateMaskOverlay,
    scheduleRender,
    scheduleAutosave,
  });
  canvasInteractions.bind();

  const { handleAction } = createImageStudioActions({
    root,
    canvas,
    loupeCanvas,
    fileInput,
    projectInput,
    fileFormat,
    savedProjects,
    database,
    documents,
    editHistory,
    interactionState,
    activeDocument,
    setSelectedAdjustmentId: (id) => { selectedAdjustmentId = id; },
    setStatus,
    updateControls,
    updateRevision,
    updateMaskOverlay,
    finishPainting: canvasInteractions.finishPainting,
    scheduleRender,
    scheduleAutosave,
    flushAllDocuments,
    shareProject,
    exportImage,
    saveProjectJson,
    closeDocument,
    refreshSavedProjects,
    renderAdjustmentList,
    refreshCropOverlay,
  });

  const eventBindings = bindImageStudioEvents({
    root,
    filterControls,
    emptyState,
    canvas,
    overlayCanvas,
    canvasFrame,
    canvasScroll,
    fileInput,
    projectInput,
    savedProjects,
    interactionState,
    activeDocument,
    selectedAdjustmentId: () => selectedAdjustmentId,
    handleAction,
    updateRevision,
    updateControls,
    setStatus,
    openImageFiles,
    importProjectJson,
    loadStoredProject,
    saveProjectJson,
    scheduleAutosave,
    refreshCropOverlay,
  });

  function dispose(): void {
    eventBindings.dispose();
    previewController.dispose();
    session.dispose();

    for (const doc of documents.values()) {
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

  void refreshSavedProjects();
  if (pendingUpload) {
    void openImageFiles([pendingUpload.file]);
  } else {
    void restoreRecentProjects();
  }

  return root;
}


export default createImageEditorPage