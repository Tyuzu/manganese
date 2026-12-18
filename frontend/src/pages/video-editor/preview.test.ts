import { describe, expect, it } from 'vitest';
import { setPreviewInteractionState } from './preview';

describe('preview interaction toggle state', () => {
  it('updates the state without removing editor and readiness classes', () => {
    const button = document.createElement('button');
    button.className = 'video-stage-toggle-btn video-editor-requires-video';
    const viewportZoom = {
      zoomLevel: 2,
      panX: 10,
      panY: 12,
      isDragging: true,
      startX: 0,
      startY: 0,
    };

    setPreviewInteractionState(true, button, viewportZoom);
    expect(button.textContent).toBe('Preview Controls: ON');
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.classList.contains('video-stage-toggle-btn')).toBe(true);
    expect(button.classList.contains('video-editor-requires-video')).toBe(true);
    expect(button.classList.contains('is-active')).toBe(true);

    setPreviewInteractionState(false, button, viewportZoom);
    expect(button.textContent).toBe('Preview Controls: OFF');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.classList.contains('is-active')).toBe(false);
    expect(viewportZoom.isDragging).toBe(false);
  });
});