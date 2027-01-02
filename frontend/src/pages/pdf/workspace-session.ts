import {
  clearPdfWorkspace,
  loadPdfWorkspace,
  setRememberPdfWorkspace,
  savePdfWorkspace,
  shouldRememberPdfWorkspace,
  type SavedPdfWorkspace,
} from './storage';

export interface PdfWorkspaceSessionDependencies {
  buildSnapshot: () => SavedPdfWorkspace | null;
  isDestroyed: () => boolean;
  hasUploadedFile: () => boolean;
  loadDocumentFile: (file: File) => Promise<void>;
  getUploadedFile: () => File | null;
  applySnapshot: (snapshot: SavedPdfWorkspace) => void;
  refresh: () => Promise<void>;
  showToast: (message: string, variant?: 'success' | 'error') => void;
}

export function createPdfWorkspaceSession({
  buildSnapshot,
  isDestroyed,
  hasUploadedFile,
  loadDocumentFile,
  getUploadedFile,
  applySnapshot,
  refresh,
  showToast,
}: PdfWorkspaceSessionDependencies) {
  let autoSaveTimer: number | null = null;

  async function saveWorkspaceLocally() {
    if (!shouldRememberPdfWorkspace()) {
      showToast('Enable “Remember this file on this device” to save the workspace', 'error');
      return;
    }

    const snapshot = buildSnapshot();
    if (!snapshot) {
      showToast('Upload a document before saving', 'error');
      return;
    }

    try {
      await savePdfWorkspace(snapshot);
      showToast('Workspace saved locally on this device', 'success');
    } catch (error) {
      console.error('PDF workspace save failed:', error);
      showToast('Could not save workspace locally', 'error');
    }
  }

  function scheduleAutoSave() {
    if (autoSaveTimer !== null) window.clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
    if (!shouldRememberPdfWorkspace() || isDestroyed()) return;

    autoSaveTimer = window.setTimeout(() => {
      autoSaveTimer = null;
      const snapshot = buildSnapshot();
      if (!snapshot || isDestroyed() || !shouldRememberPdfWorkspace()) return;
      void savePdfWorkspace(snapshot).catch((error) => {
        console.error('PDF workspace autosave failed:', error);
      });
    }, 500);
  }

  async function setRemembering(remember: boolean) {
    setRememberPdfWorkspace(remember);
    if (!remember) {
      if (autoSaveTimer !== null) window.clearTimeout(autoSaveTimer);
      autoSaveTimer = null;
      try {
        await clearPdfWorkspace();
        showToast('This workspace will not be remembered on this device');
      } catch (error) {
        console.error('PDF workspace clear failed:', error);
        showToast('Could not remove the saved workspace', 'error');
      }
      return;
    }

    scheduleAutoSave();
    showToast('This workspace will be remembered on this device', 'success');
  }

  async function restoreSavedWorkspace() {
    if (!shouldRememberPdfWorkspace()) return;
    try {
      const saved = await loadPdfWorkspace();
      if (!saved || isDestroyed() || hasUploadedFile()) return;

      const file = new File([saved.sourceFile], saved.fileName, {
        type: saved.sourceMimeType,
      });
      await loadDocumentFile(file);

      if (isDestroyed() || getUploadedFile() !== file) return;

      applySnapshot(saved);
      await refresh();
      showToast('Restored locally saved workspace', 'success');
    } catch (error) {
      console.error('PDF workspace restore failed:', error);
      showToast('Could not restore the locally saved workspace', 'error');
    }
  }

  return { saveWorkspaceLocally, restoreSavedWorkspace, scheduleAutoSave, setRemembering };
}
