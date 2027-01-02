import { createEditorFooter, createEditorShell } from '../shared';

export interface PdfEditorLayoutDependencies {
  nav: HTMLElement;
  workspace: HTMLElement;
  stage: HTMLElement;
  previewContainer: HTMLElement;
  resetEditor: () => void;
  saveWorkspace: () => void;
  rememberControl: HTMLElement;
  onFileDropped: (file: File) => void;
}

export function createPdfEditorLayout({
  nav,
  workspace,
  stage,
  previewContainer,
  resetEditor,
  saveWorkspace,
  rememberControl,
  onFileDropped,
}: PdfEditorLayoutDependencies) {
  const footer = createEditorFooter(resetEditor, saveWorkspace, undefined, undefined, rememberControl);
  const saveButton = footer.querySelector<HTMLButtonElement>('.editor-save-btn');
  const { root, modal, fullscreenButton } = createEditorShell({
    title: 'PDF Editor',
    nav,
    workspace,
    footer,
    onReset: resetEditor,
    onToggleFullscreen: toggleEditorFullscreen,
    modalClassName: 'editor-surface pdf-editor-surface',
  });
  root.classList.add('pdf-editor-root');

  function syncTabPlacement() {
    const shell = modal.querySelector('.editor-shell-wrapper');
    if (window.matchMedia('(max-width: 768px)').matches) {
      stage.append(nav);
    } else if (shell) {
      shell.insertBefore(nav, workspace);
    }
  }

  function updateFullscreenButton() {
    if (!fullscreenButton) return;
    fullscreenButton.textContent = document.fullscreenElement === modal ? '⤡' : '⤢';
  }

  function toggleEditorFullscreen() {
    if (!document.fullscreenEnabled) return;
    if (document.fullscreenElement === modal) {
      void document.exitFullscreen();
    } else {
      void modal.requestFullscreen();
    }
  }

  const onDragOver = (event: DragEvent) => {
    event.preventDefault();
    previewContainer.classList.add('is-dragging');
  };
  const onDragLeave = (event: DragEvent) => {
    event.preventDefault();
    previewContainer.classList.remove('is-dragging');
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    previewContainer.classList.remove('is-dragging');
    const file = event.dataTransfer?.files[0];
    if (file) onFileDropped(file);
  };

  window.addEventListener('resize', syncTabPlacement);
  document.addEventListener('fullscreenchange', updateFullscreenButton);
  previewContainer.addEventListener('dragover', onDragOver);
  previewContainer.addEventListener('dragleave', onDragLeave);
  previewContainer.addEventListener('drop', onDrop);
  syncTabPlacement();
  updateFullscreenButton();

  function dispose() {
    window.removeEventListener('resize', syncTabPlacement);
    document.removeEventListener('fullscreenchange', updateFullscreenButton);
    previewContainer.removeEventListener('dragover', onDragOver);
    previewContainer.removeEventListener('dragleave', onDragLeave);
    previewContainer.removeEventListener('drop', onDrop);
  }

  return {
    root,
    modal,
    fullscreenButton,
    updateFullscreenButton,
    toggleEditorFullscreen,
    setSaveEnabled: (enabled: boolean) => {
      if (saveButton) saveButton.disabled = !enabled;
    },
    dispose,
  };
}
