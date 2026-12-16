import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVideoEditorLayout } from './layout';

describe('video editor readiness gate', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps editing controls hidden until the video is ready', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
    const layout = createVideoEditorLayout({
      fileInput: document.createElement('input'),
      interactionToggleButton: document.createElement('button'),
      toolContainer: document.createElement('div'),
      videoContainer: document.createElement('div'),
      playerHud: document.createElement('div'),
      timelineContainer: document.createElement('div'),
      sidePanelNav: document.createElement('nav'),
      onUndo: vi.fn(),
      onRedo: vi.fn(),
      onFlushVideo: vi.fn(),
      onRenderVideo: vi.fn(),
      zoomIn: vi.fn(),
      zoomOut: vi.fn(),
      resetZoom: vi.fn(),
      resetEditor: vi.fn(),
      saveChanges: vi.fn(),
    });

    expect(layout.modal.classList.contains('is-video-ready')).toBe(false);
    expect(layout.modal.querySelector('.editor-import-label')).not.toBeNull();
    expect(layout.modal.querySelectorAll('.video-editor-requires-video').length).toBeGreaterThan(0);

    layout.setVideoReady(true);
    expect(layout.modal.classList.contains('is-video-ready')).toBe(true);
    layout.setVideoReady(false);
    expect(layout.modal.classList.contains('is-video-ready')).toBe(false);

    layout.modal.remove();
  });
});