import { describe, expect, it, vi } from 'vitest';
import { bindVideoPreviewInteraction } from './interaction';

function pointerEvent(type: string, pointerId: number, x: number, y: number): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    pointerId: { value: pointerId },
    clientX: { value: x },
    clientY: { value: y },
  });
  return event;
}

function createInteractionHarness() {
  const videoElement = document.createElement('video');
  videoElement.src = 'https://example.test/video.mp4';
  const videoContainer = document.createElement('div');
  const captionOverlay = document.createElement('div');
  const interactionToggleButton = document.createElement('button');
  const viewportZoom = {
    zoomLevel: 1,
    panX: 0,
    panY: 0,
    isDragging: false,
    startX: 0,
    startY: 0,
  };
  let interactionMode = false;
  let captionX = 50;
  let captionY = 50;
  const pushState = vi.fn();
  const applyVideoFilters = vi.fn();

  videoContainer.getBoundingClientRect = () => ({
    x: 0, y: 0, left: 0, top: 0, right: 100, bottom: 100,
    width: 100, height: 100, toJSON: () => ({}),
  });
  captionOverlay.getBoundingClientRect = () => ({
    x: 40, y: 40, left: 40, top: 40, right: 60, bottom: 60,
    width: 20, height: 20, toJSON: () => ({}),
  });
  Object.defineProperties(videoContainer, {
    clientWidth: { value: 100 },
    clientHeight: { value: 100 },
  });
  Object.defineProperties(videoElement, {
    offsetWidth: { value: 100 },
    offsetHeight: { value: 100 },
  });

  bindVideoPreviewInteraction({
    videoElement,
    videoContainer,
    captionOverlay,
    interactionToggleButton,
    viewportZoom,
    getInteractionMode: () => interactionMode,
    setInteractionMode: (enabled) => { interactionMode = enabled; },
    getCaptionX: () => captionX,
    setCaptionX: (value) => { captionX = value; },
    getCaptionY: () => captionY,
    setCaptionY: (value) => { captionY = value; },
    pushState,
    applyVideoFilters,
  });

  return {
    videoContainer,
    captionOverlay,
    interactionToggleButton,
    viewportZoom,
    pushState,
    applyVideoFilters,
    getCaptionX: () => captionX,
    getCaptionY: () => captionY,
  };
}

describe('mobile preview pointer interactions', () => {
  it('drags captions with touch pointer events when preview controls are off', () => {
    const harness = createInteractionHarness();

    harness.captionOverlay.dispatchEvent(pointerEvent('pointerdown', 1, 50, 50));
    harness.captionOverlay.dispatchEvent(pointerEvent('pointermove', 1, 75, 85));
    harness.captionOverlay.dispatchEvent(pointerEvent('pointerup', 1, 75, 85));

    expect(harness.getCaptionX()).toBe(65);
    expect(harness.getCaptionY()).toBe(75);
    expect(harness.pushState).toHaveBeenCalledOnce();
  });

  it('supports pinch zoom with touch pointers when preview controls are on', () => {
    const harness = createInteractionHarness();
    harness.interactionToggleButton.click();

    expect(harness.videoContainer.style.touchAction).toBe('none');
    harness.videoContainer.dispatchEvent(pointerEvent('pointerdown', 1, 30, 50));
    harness.videoContainer.dispatchEvent(pointerEvent('pointerdown', 2, 70, 50));
    harness.videoContainer.dispatchEvent(pointerEvent('pointermove', 2, 90, 50));

    expect(harness.viewportZoom.zoomLevel).toBeCloseTo(1.5);
    expect(harness.applyVideoFilters).toHaveBeenCalled();
  });

  it('pans a zoomed preview and ends dragging on pointer cancellation', () => {
    const harness = createInteractionHarness();
    harness.viewportZoom.zoomLevel = 2;
    harness.interactionToggleButton.click();
    harness.videoContainer.dispatchEvent(pointerEvent('pointerdown', 1, 20, 20));
    harness.videoContainer.dispatchEvent(pointerEvent('pointermove', 1, 30, 35));

    expect(harness.viewportZoom.panX).toBe(10);
    expect(harness.viewportZoom.panY).toBe(15);
    expect(harness.viewportZoom.isDragging).toBe(true);

    harness.videoContainer.dispatchEvent(pointerEvent('pointercancel', 1, 30, 35));
    expect(harness.viewportZoom.isDragging).toBe(false);
  });
});