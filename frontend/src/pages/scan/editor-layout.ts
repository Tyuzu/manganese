import { createEditorFooter, createEditorShell } from '../shared';

export interface ScanEditorLayoutDependencies {
  root: HTMLElement;
  nav: HTMLElement;
  workspace: HTMLElement;
  stage: HTMLElement;
  previewFrame: HTMLElement;
  onReset: () => void;
  onSave: () => void;
  onFilesDropped: (files: FileList) => void;
  onDispose: () => void;
}

export function createScanEditorLayout({
  root,
  nav,
  workspace,
  stage,
  previewFrame,
  onReset,
  onSave,
  onFilesDropped,
  onDispose,
}: ScanEditorLayoutDependencies) {
  const footer = createEditorFooter(onReset, onSave);
  const { root: editorRoot, modal, fullscreenButton } = createEditorShell({
    title: 'Document Studio',
    nav,
    workspace,
    footer,
    onReset,
    onToggleFullscreen: () => {
      if (!document.fullscreenEnabled) return;
      if (document.fullscreenElement === modal) {
        void document.exitFullscreen();
      } else {
        void modal.requestFullscreen();
      }
    },
    rootClassName: 'scan-editor-root',
    modalClassName: 'scan-editor-modal',
  });

  modal.querySelector('.editor-title-row')?.classList.add('scan-title-row');
  root.append(editorRoot);

  const syncTabPlacement = () => {
    const shell = modal.querySelector('.editor-shell-wrapper');
    if (window.matchMedia('(max-width: 768px)').matches) {
      stage.append(nav);
    } else if (shell) {
      shell.insertBefore(nav, workspace);
    }
  };
  window.addEventListener('resize', syncTabPlacement);
  syncTabPlacement();

  const updateFullscreenButton = () => {
    const isFullscreen = document.fullscreenElement === modal;
    fullscreenButton.textContent = isFullscreen ? '⤡' : '⤢';
    fullscreenButton.title = isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen';
    fullscreenButton.setAttribute('aria-label', fullscreenButton.title);
  };
  document.addEventListener('fullscreenchange', updateFullscreenButton);
  updateFullscreenButton();

  const onDragOver = (event: DragEvent) => {
    event.preventDefault();
    previewFrame.classList.add('is-dragging');
  };
  const onDragLeave = (event: DragEvent) => {
    if (!stage.contains(event.relatedTarget as Node)) {
      previewFrame.classList.remove('is-dragging');
    }
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    previewFrame.classList.remove('is-dragging');
    if (event.dataTransfer?.files) onFilesDropped(event.dataTransfer.files);
  };
  stage.addEventListener('dragover', onDragOver);
  stage.addEventListener('dragleave', onDragLeave);
  stage.addEventListener('drop', onDrop);

  let disposed = false;
  let observer: MutationObserver | null = null;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    document.removeEventListener('fullscreenchange', updateFullscreenButton);
    window.removeEventListener('resize', syncTabPlacement);
    stage.removeEventListener('dragover', onDragOver);
    stage.removeEventListener('dragleave', onDragLeave);
    stage.removeEventListener('drop', onDrop);
    onDispose();
  };

  const observeRemoval = () => {
    if (observer || disposed) return;
    observer = new MutationObserver(() => {
      if (!root.isConnected) dispose();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  };

  return { editorRoot, modal, dispose, observeRemoval };
}
