import { describe, expect, it, vi } from 'vitest';
import type { CaptionStyle, CaptionTrack, TimedCaption } from './types';
import { createCaptionController } from './captions-controller';

const style: CaptionStyle = {
  size: 22,
  weight: '700',
  background: 'rgba(0,0,0,0.6)',
  shadow: true,
  x: 50,
  y: 80,
};

function createHarness() {
  const captionOverlay = document.createElement('div');
  const videoContainer = document.createElement('div');
  const videoElement = document.createElement('video');
  let tracks: CaptionTrack[] = [];
  let activeTrackId: number | null = null;
  let segments: TimedCaption[] = [{ id: 1, start: 2, end: 4, text: 'Hello', style }];
  let text = 'Hello';
  let currentTime = 3;
  let currentStyle = { ...style };
  const renderTimelineRows = vi.fn();
  const pushState = vi.fn();
  const renderToolControls = vi.fn();

  videoContainer.getBoundingClientRect = () => ({
    x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 100,
    width: 200, height: 100, toJSON: () => ({}),
  });
  videoElement.getBoundingClientRect = () => ({
    x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 100,
    width: 200, height: 100, toJSON: () => ({}),
  });

  const controller = createCaptionController({
    captionOverlay,
    videoContainer,
    videoElement,
    getCaptionTracks: () => tracks,
    setCaptionTracks: (next) => { tracks = next; },
    getActiveCaptionTrackId: () => activeTrackId,
    setActiveCaptionTrackId: (next) => { activeTrackId = next; },
    getCaptionSegments: () => segments,
    setCaptionSegments: (next) => { segments = next; },
    getCaptionText: () => text,
    setCaptionText: (next) => { text = next; },
    getCurrentTime: () => currentTime,
    getDuration: () => 10,
    getCurrentCaptionStyle: () => currentStyle,
    setCurrentCaptionStyle: (next) => { currentStyle = next; },
    getZoomLevel: () => 1.5,
    renderTimelineRows,
    pushState,
    renderToolControls,
  });

  return {
    controller,
    captionOverlay,
    renderTimelineRows,
    pushState,
    renderToolControls,
    getTracks: () => tracks,
    getActiveTrackId: () => activeTrackId,
    getSegments: () => segments,
    setCurrentTime: (next: number) => { currentTime = next; },
    setText: (next: string) => { text = next; },
  };
}

describe('video caption controller', () => {
  it('creates and selects the primary track from existing caption segments', () => {
    const harness = createHarness();
    const track = harness.controller.ensureCaptionTrack();

    expect(track.label).toBe('Primary Captions');
    expect(track.segments).toEqual(harness.getSegments());
    expect(harness.getActiveTrackId()).toBe(track.id);
    expect(harness.getTracks()).toHaveLength(1);
  });

  it('renders the active timed caption and applies its style and viewport zoom', () => {
    const harness = createHarness();
    harness.controller.updateCaptions();

    expect(harness.captionOverlay.textContent).toBe('Hello');
    expect(harness.captionOverlay.style.fontSize).toBe('22px');
    expect(harness.captionOverlay.style.transform).toBe('translate(-50%, -50%) scale(1.5)');
    expect(harness.captionOverlay.classList.contains('hidden-state')).toBe(false);
  });

  it('updates the active cue and mirrors the track segments into editor state', () => {
    const harness = createHarness();
    const track = harness.controller.ensureCaptionTrack();
    harness.setText('Updated');
    harness.controller.applyActiveCaptionEdits(true, false);

    expect(track.segments[0].text).toBe('Updated');
    expect(harness.getSegments()[0].text).toBe('Updated');
  });
});
