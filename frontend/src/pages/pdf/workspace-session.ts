import {
  loadPdfWorkspace,
  savePdfWorkspace,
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
  async function saveWorkspaceLocally() {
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

  async function restoreSavedWorkspace() {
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

  return { saveWorkspaceLocally, restoreSavedWorkspace };
}
