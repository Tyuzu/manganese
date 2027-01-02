import { describe, expect, it } from 'vitest';
import { createTimelineView } from './timeline-view';

function rect(left: number, width: number) {
  return {
    x: left, y: 0, left, top: 0, right: left + width, bottom: 40,
    width, height: 40, toJSON: () => ({}),
  };
}

describe('video timeline view', () => {
  it('scrubs the playhead, updates trim markers, and renders additional tracks', () => {
    const videoElement = document.createElement('video');
    const timelineTrackArea = document.createElement('div');
    const playheadLine = document.createElement('div');
    const trimStartMarker = document.createElement('div');
    const trimEndMarker = document.createElement('div');
    const trimActiveZone = document.createElement('div');
    const videoTrackSegment = document.createElement('div');
    const duration = 20;
    timelineTrackArea.getBoundingClientRect = () => rect(100, 200);
    const controller = createTimelineView({
      videoElement,
      timelineTrackArea,
      playheadLine,
      trimStartMarker,
      trimEndMarker,
      trimActiveZone,
      videoTrackSegment,
      getDuration: () => duration,
      getTrimStart: () => 4,
      getTrimEnd: () => 16,
      getAudioTracks: () => [{ id: 1, label: 'Music', fileName: 'music.wav', dataUrl: null, volume: 0.5, trimStart: 0, trimEnd: 20, enabled: true }],
      getCaptionTracks: () => [{ id: 2, label: 'Captions', color: '#fff', enabled: false, segments: [] }],
    });

    controller.beginScrub(150);
    expect(videoElement.currentTime).toBe(5);
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 250 }));
    expect(videoElement.currentTime).toBe(15);

    controller.updateTrimMarkers();
    expect(trimStartMarker.style.left).toBe('20%');
    expect(trimEndMarker.style.left).toBe('80%');
    expect(trimActiveZone.style.right).toBe('20%');

    controller.renderTimelineRows();
    expect(timelineTrackArea.querySelector('.timeline-row-audio')?.textContent).toContain('Music • Live');
    expect(timelineTrackArea.querySelector('.timeline-row-caption')?.textContent).toContain('Captions • Hidden');

    controller.dispose();
    const previousTime = videoElement.currentTime;
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 200 }));
    expect(videoElement.currentTime).toBe(previousTime);
  });
});
