import { div } from '../../components/ui/dom';
import type { AudioTrack, CaptionTrack } from './types';
import { clampValue } from './utils';

export interface TimelineViewContext {
  videoElement: HTMLVideoElement;
  timelineTrackArea: HTMLElement;
  playheadLine: HTMLElement;
  trimStartMarker: HTMLElement;
  trimEndMarker: HTMLElement;
  trimActiveZone: HTMLElement;
  videoTrackSegment: HTMLElement;
  getDuration: () => number;
  getTrimStart: () => number;
  getTrimEnd: () => number;
  getAudioTracks: () => AudioTrack[];
  getCaptionTracks: () => CaptionTrack[];
}

export function createTimelineView(context: TimelineViewContext) {
  const {
    videoElement, timelineTrackArea, playheadLine, trimStartMarker, trimEndMarker,
    trimActiveZone, videoTrackSegment, getDuration, getTrimStart, getTrimEnd,
    getAudioTracks, getCaptionTracks,
  } = context;
  let isScrubbing = false;

  function updatePlayheadFromMouseEvent(event: MouseEvent): void {
    const rect = timelineTrackArea.getBoundingClientRect();
    const duration = getDuration();
    if (!rect.width || !duration) return;
    const ratio = clampValue((event.clientX - rect.left) / rect.width, 0, 1);
    videoElement.currentTime = ratio * duration;
  }

  function beginScrub(clientX: number): void {
    const duration = getDuration();
    if (!duration) return;
    const rect = timelineTrackArea.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = clampValue((clientX - rect.left) / rect.width, 0, 1);
    videoElement.currentTime = ratio * duration;
    isScrubbing = true;
  }

  const handleMouseMove = (event: MouseEvent): void => {
    if (isScrubbing) updatePlayheadFromMouseEvent(event);
  };
  const handleMouseUp = (): void => { isScrubbing = false; };
  window.addEventListener('mousemove', handleMouseMove);
  window.addEventListener('mouseup', handleMouseUp);

  function updateTrimMarkers(): void {
    const duration = getDuration();
    if (!duration) return;
    const startPct = (getTrimStart() / duration) * 100;
    const endPct = (getTrimEnd() / duration) * 100;
    trimStartMarker.style.left = `${startPct}%`;
    trimEndMarker.style.left = `${endPct}%`;
    trimActiveZone.style.left = `${startPct}%`;
    trimActiveZone.style.right = `${100 - endPct}%`;
  }

  function renderTimelineRows(): void {
    const rows: HTMLElement[] = [videoTrackSegment];
    for (const track of getAudioTracks()) {
      rows.push(div({ className: 'timeline-row-audio' },
        div({ className: 'timeline-row-label' }, `${track.label || 'Audio'} ${track.enabled ? '• Live' : '• Muted'}`),
        div({ className: 'timeline-row-meta' }, `${(track.volume * 100).toFixed(0)}%`),
      ));
    }
    for (const track of getCaptionTracks()) {
      rows.push(div({ className: 'timeline-row-caption' },
        div({ className: 'timeline-row-label' }, `${track.label || 'Captions'} ${track.enabled ? '• Visible' : '• Hidden'}`),
        div({ className: 'timeline-row-meta' }, `${track.segments.length} cues`),
      ));
    }
    timelineTrackArea.replaceChildren(playheadLine, ...rows);
  }

  function dispose(): void {
    window.removeEventListener('mousemove', handleMouseMove);
    window.removeEventListener('mouseup', handleMouseUp);
  }

  return { beginScrub, updateTrimMarkers, renderTimelineRows, dispose };
}
