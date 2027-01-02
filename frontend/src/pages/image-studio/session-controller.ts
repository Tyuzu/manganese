import ExifReader from 'exifreader';
import type { EditorDocument, ExportMime, StoredProject } from './types';
import { BitmapCache } from './bitmap-cache';
import { WorkerRenderer } from './worker-renderer';
import { canvasToBlob } from './renderer-assets';
import { stateFromDocument } from './project-state';

import type { ProjectDatabase } from './storage';
import { createDocumentFromBlob } from './document';
import { downloadRenderResult, exportImage as exportImageWithRenderer } from './export';
import { buildPortableProject, exportProjectJson, parseProjectJson } from './project';
import type { CanvasInteractionState } from './canvas-interactions';
import type { createPreviewController } from './preview-controller';
import { getRememberedActiveProject, rememberActiveProject } from './active-project';

async function importRemote<T>(url: string): Promise<T> {
  return await import(/* @vite-ignore */ url);
}

type PreviewController = ReturnType<typeof createPreviewController>;

export interface ImageStudioSessionContext {
  root: HTMLDivElement;
  canvas: HTMLCanvasElement;
  overlayCanvas: HTMLCanvasElement;
  fileFormat: HTMLSelectElement;
  savedProjects: HTMLSelectElement;
  database: ProjectDatabase;
  bitmapCache: BitmapCache;
  documents: Map<string, EditorDocument>;
  interactionState: CanvasInteractionState;
  previewController: PreviewController;
  activeDocument: () => EditorDocument | null;
  activeId: () => string | null;
  setActiveId: (id: string | null) => void;
  getRenderer: () => WorkerRenderer;
  setRenderer: (renderer: WorkerRenderer) => void;
  createWorkerRenderer: () => WorkerRenderer;
  setLoading: (loading: boolean) => void;
  setStatus: (message: string) => void;
  renderTabs: () => void;
  updateControls: () => void;
  scheduleRender: (delay?: number) => void;
  query: <T extends HTMLElement>(selector: string) => T;
}

export function createImageStudioSession(context: ImageStudioSessionContext) {
  const {
    root, canvas, overlayCanvas, fileFormat, savedProjects, database, bitmapCache,
    documents, interactionState, previewController, activeDocument, activeId, setActiveId,
    getRenderer, setRenderer, createWorkerRenderer, setLoading, setStatus,
    renderTabs, updateControls, scheduleRender, query,
  } = context;
  let autosaveTimer = 0;

  async function saveDocument(doc: EditorDocument): Promise<boolean> {
    try {
      let maskBlob: Blob | null = null;
      if (doc.hasMask) maskBlob = await canvasToBlob(doc.maskCanvas, 'image/png');
      let thumbnail: Blob | null = null;
      const thumbnailCanvas = document.createElement('canvas');
      const thumbnailScale = Math.min(1, 240 / Math.max(doc.width, doc.height));
      thumbnailCanvas.width = Math.max(1, Math.round(doc.width * thumbnailScale));
      thumbnailCanvas.height = Math.max(1, Math.round(doc.height * thumbnailScale));
      const thumbnailContext = thumbnailCanvas.getContext('2d');
      if (thumbnailContext) {
        thumbnailContext.drawImage(doc.bitmap, 0, 0, thumbnailCanvas.width, thumbnailCanvas.height);
        thumbnail = await canvasToBlob(thumbnailCanvas, 'image/jpeg', 0.82);
      }
      const record: StoredProject = {
        id: doc.id, name: doc.name, updatedAt: Date.now(), state: stateFromDocument(doc),
        source: doc.source, mask: maskBlob, thumbnail,
      };
      await database.put(record);
      setStatus('Saved locally');
      void refreshSavedProjects();
      return true;
    } catch (error) {
      setStatus(error instanceof Error ? 'Autosave failed: ' + error.message : 'Autosave failed');
      return false;
    }
  }

  function scheduleAutosave(): void {
    window.clearTimeout(autosaveTimer);
    autosaveTimer = window.setTimeout(() => {
      const doc = activeDocument();
      if (doc) void saveDocument(doc);
    }, 550);
  }

  async function refreshSavedProjects(): Promise<void> {
    try {
      const records = await database.all();
      records.sort((a, b) => b.updatedAt - a.updatedAt);
      savedProjects.replaceChildren();
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = 'Saved projects';
      savedProjects.appendChild(placeholder);
      for (const record of records) {
        const option = document.createElement('option');
        option.value = record.id;
        option.textContent = record.name + ' · ' + new Date(record.updatedAt).toLocaleDateString();
        savedProjects.appendChild(option);
      }
    } catch {
      // IndexedDB may be disabled. Editing still works for this session.
    }
  }

  async function registerDocument(doc: EditorDocument): Promise<void> {
    documents.set(doc.id, doc);
    const saved = await saveDocument(doc);
    if (saved) rememberActiveProject(doc.id);
    const renderer = getRenderer();
    if (renderer.available) renderer.load(doc.id, await createImageBitmap(doc.bitmap));
    setActiveId(doc.id);
    updateControls();
    renderTabs();
    requestAnimationFrame(() => {
      scheduleRender(0);
      void previewController.render();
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
      if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i.test(file.name)) continue;
      setLoading(true);
      try {
        setStatus('Opening ' + file.name + '…');
        await registerDocument(await createDocumentFromBlob(file, file.name));
      } catch (error) {
        setStatus(error instanceof Error ? 'Could not open image: ' + error.message : 'Could not open image');
      } finally {
        setLoading(false);
      }
    }
  }

  async function loadStoredProject(id: string): Promise<void> {
    if (documents.has(id)) { activateDocument(id); return; }
    try {
      setStatus('Loading saved project…');
      const record = await database.get(id);
      if (!record) { setStatus('Saved project not found'); return; }
      const doc = await createDocumentFromBlob(record.source, record.name, record.state, record.mask);
      await registerDocument(doc);
      setStatus('Project restored');
    } catch (error) {
      setStatus(error instanceof Error ? 'Could not restore project: ' + error.message : 'Could not restore project');
    }
  }

  function activateDocument(id: string): void {
    if (!documents.has(id)) return;
    previewController.cancelCurrent();
    setActiveId(id);
    rememberActiveProject(id);
    interactionState.brushActive = false;
    renderTabs();
    updateControls();
    scheduleRender(120);
  }

  function closeDocument(id: string): void {
    const doc = documents.get(id);
    if (!doc) return;
    getRenderer().unload(doc.id);
    doc.bitmap.close();
    documents.delete(id);
    previewController.cancelCurrent();
    bitmapCache.clear();
    if (activeId() === id) {
      const nextId = documents.size ? Array.from(documents.keys()).slice(-1)[0] || null : null;
      setActiveId(nextId);
      rememberActiveProject(nextId);
    }
    interactionState.brushActive = false;
    renderTabs();
    updateControls();
    if (activeId()) scheduleRender(0);
    else { canvas.width = 1; canvas.height = 1; setStatus('No document open'); }
  }

  async function flushAllDocuments(): Promise<void> {
    previewController.clearScheduled();
    window.clearTimeout(autosaveTimer);
    previewController.invalidate();
    for (const doc of documents.values()) {
      getRenderer().unload(doc.id);
      doc.bitmap.close();
      const maskCtx = doc.maskCanvas.getContext('2d');
      maskCtx?.clearRect(0, 0, doc.maskCanvas.width, doc.maskCanvas.height);
      doc.maskCanvas.width = 1;
      doc.maskCanvas.height = 1;
    }
    documents.clear();
    setActiveId(null);
    rememberActiveProject(null);
    interactionState.brushActive = false;
    interactionState.painting = false;
    interactionState.panning = false;
    interactionState.lastPaintPoint = null;
    bitmapCache.clear();
    try {
      await database.clearAll();
      savedProjects.replaceChildren();
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = 'Saved projects';
      savedProjects.appendChild(placeholder);
    } catch {
      // Keep the empty state consistent even if local storage is unavailable.
    }
    getRenderer().dispose();
    setRenderer(createWorkerRenderer());
    renderTabs();
    updateControls();
    canvas.width = 1;
    canvas.height = 1;
    overlayCanvas.width = 1;
    overlayCanvas.height = 1;
    overlayCanvas.style.display = 'none';
    setStatus('Memory flushed');
  }

  async function shareProject(): Promise<void> {
    const doc = activeDocument();
    if (!doc) { setStatus('Open a document before sharing'); return; }
    try {
      setStatus('Preparing project to share…');
      const project = await buildPortableProject(doc);
      const file = new File([JSON.stringify(project)], doc.name.replace(/\.[^.]+$/, '') + '.image-studio.json', { type: 'application/json' });
      if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
        await navigator.share({ title: doc.name, text: 'Image Studio project', files: [file] });
        setStatus('Project shared');
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(JSON.stringify(project));
        setStatus('Portable project JSON copied to clipboard');
      } else {
        await exportProjectJson(doc);
        setStatus('Project downloaded for sharing');
      }
    } catch (error) {
      setStatus(error instanceof Error ? 'Share failed: ' + error.message : 'Share failed');
    }
  }

  async function importProjectJson(file: File): Promise<void> {
    try {
      setStatus('Importing project…');
      const parsed = await parseProjectJson(file);
      const doc = await createDocumentFromBlob(parsed.source, parsed.state.name || 'Imported project', { ...parsed.state, id: crypto.randomUUID() }, parsed.mask);
      await registerDocument(doc);
      setStatus('Project imported');
    } catch (error) {
      setStatus(error instanceof Error ? 'Project import failed: ' + error.message : 'Project import failed');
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
    button?.setAttribute('disabled', 'true');
    try {
      setStatus('Preparing full-resolution export…');
      const result = await exportImageWithRenderer(doc, getRenderer(), mime === 'application/pdf' ? 'image/png' : mime, quality, setStatus);
      if (mime === 'application/pdf') {
        const { jsPDF } = await importRemote<any>('https://esm.sh/jspdf@4.2.1');
        const pdf = new jsPDF({ orientation: result.width >= result.height ? 'landscape' : 'portrait', unit: 'px', format: [result.width, result.height], hotfixes: ['px_scaling'] });
        if (!result.blob) throw new Error('Could not prepare PDF image');
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(result.blob!);
        });
        pdf.addImage(dataUrl, 'PNG', 0, 0, result.width, result.height);
        pdf.save(doc.name.replace(/\.[^.]+$/, '') + '-edited.pdf');
      } else downloadRenderResult(doc, result, mime);
    } catch (error) {
      setStatus(error instanceof Error ? 'Export failed: ' + error.message : 'Export failed');
    } finally {
      button?.removeAttribute('disabled');
    }
  }

  async function restoreRecentProjects(): Promise<void> {
    await refreshSavedProjects();
    const rememberedId = getRememberedActiveProject();
    if (!rememberedId) return;
    try {
      const record = await database.get(rememberedId);
      if (!record) { rememberActiveProject(null); return; }
      await loadStoredProject(rememberedId);
    } catch {
      rememberActiveProject(null);
    }
  }

  function dispose(): void { window.clearTimeout(autosaveTimer); }

  return {
    saveDocument, scheduleAutosave, refreshSavedProjects, registerDocument,
    openImageFiles, loadStoredProject, activateDocument, closeDocument,
    flushAllDocuments, shareProject, importProjectJson, exportImage,
    restoreRecentProjects, dispose,
  };
}
