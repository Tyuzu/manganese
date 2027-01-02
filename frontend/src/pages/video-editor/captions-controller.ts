import type { CaptionStyle, CaptionTrack, TimedCaption } from './types';
import { buildSrtFromSegments, parseSrtText } from './captions';
import { cloneCaptionSegments } from './utils';

export interface CaptionControllerContext {
  captionOverlay: HTMLElement;
  videoContainer: HTMLDivElement;
  videoElement: HTMLVideoElement;
  getCaptionTracks: () => CaptionTrack[];
  setCaptionTracks: (tracks: CaptionTrack[]) => void;
  getActiveCaptionTrackId: () => number | null;
  setActiveCaptionTrackId: (id: number | null) => void;
  getCaptionSegments: () => TimedCaption[];
  setCaptionSegments: (segments: TimedCaption[]) => void;
  getCaptionText: () => string;
  setCaptionText: (text: string) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getCurrentCaptionStyle: () => CaptionStyle;
  setCurrentCaptionStyle: (style: CaptionStyle) => void;
  getZoomLevel: () => number;
  renderTimelineRows: () => void;
  pushState: () => void;
  renderToolControls: () => void;
}

export function createCaptionController(context: CaptionControllerContext) {
  const {
    captionOverlay, videoContainer, videoElement,
    getCaptionTracks, setCaptionTracks, getActiveCaptionTrackId, setActiveCaptionTrackId,
    getCaptionSegments, setCaptionSegments, getCaptionText, setCaptionText,
    getCurrentTime, getDuration, getCurrentCaptionStyle, setCurrentCaptionStyle,
    getZoomLevel, renderTimelineRows, pushState, renderToolControls,
  } = context;

  function ensureCaptionTrack(): CaptionTrack {
    let tracks = getCaptionTracks();
    if (!tracks.length) {
      const defaultTrack: CaptionTrack = {
        id: Date.now() + Math.floor(Math.random() * 1000),
        label: 'Primary Captions',
        color: '#a78bfa',
        enabled: true,
        segments: cloneCaptionSegments(getCaptionSegments()),
      };
      tracks = [defaultTrack];
      setCaptionTracks(tracks);
    }
    const activeTrack = tracks.find((track) => track.id === getActiveCaptionTrackId()) ?? tracks[0];
    if (!activeTrack) {
      const fallbackTrack: CaptionTrack = {
        id: Date.now() + Math.floor(Math.random() * 1000),
        label: 'Primary Captions',
        color: '#a78bfa',
        enabled: true,
        segments: cloneCaptionSegments(getCaptionSegments()),
      };
      setCaptionTracks([fallbackTrack]);
      setActiveCaptionTrackId(fallbackTrack.id);
      return fallbackTrack;
    }
    setActiveCaptionTrackId(activeTrack.id);
    return activeTrack;
  }

  function syncCurrentCaptionTrack(): void {
    const currentTrack = ensureCaptionTrack();
    currentTrack.segments = cloneCaptionSegments(getCaptionSegments());
    currentTrack.label = currentTrack.label || 'Captions';
  }

  function applyActiveCaptionEdits(updateText = false, updateStyle = false): void {
    const activeTrack = ensureCaptionTrack();
    const activeCue = activeTrack.segments.find((segment) =>
      getCurrentTime() >= segment.start && getCurrentTime() <= segment.end,
    );
    if (!activeCue) return;
    if (updateText) activeCue.text = getCaptionText();
    if (updateStyle) activeCue.style = getCurrentCaptionStyle();
    setCaptionSegments(cloneCaptionSegments(activeTrack.segments));
    updateCaptions();
  }

  function getActiveCaption(): TimedCaption | null {
    const activeTrack = ensureCaptionTrack();
    const activeSegments = activeTrack.segments.length ? activeTrack.segments : getCaptionSegments();
    const activeCaption = activeSegments.find((segment) =>
      getCurrentTime() >= segment.start && getCurrentTime() <= segment.end,
    );
    if (activeCaption) return activeCaption;
    if (!getCaptionText().trim()) return null;
    return {
      id: 0,
      start: 0,
      end: getDuration() || 0,
      text: getCaptionText(),
      style: getCurrentCaptionStyle(),
    };
  }

  function updateCaptions(): void {
    const activeCaption = getActiveCaption();
    const resolvedText = activeCaption?.text ?? getCaptionText();
    if (!resolvedText.trim()) {
      captionOverlay.classList.add('hidden-state');
      return;
    }
    const styleSource = activeCaption?.style ?? getCurrentCaptionStyle();
    captionOverlay.textContent = resolvedText;
    captionOverlay.style.fontSize = `${styleSource.size}px`;
    captionOverlay.style.fontWeight = styleSource.weight;
    captionOverlay.style.backgroundColor = styleSource.background;
    captionOverlay.style.textShadow = styleSource.shadow ? '0 2px 4px rgba(0,0,0,0.8)' : 'none';
    const containerRect = videoContainer.getBoundingClientRect();
    const videoRect = videoElement.getBoundingClientRect();
    const left = videoRect.left - containerRect.left + (styleSource.x / 100) * videoRect.width;
    const top = videoRect.top - containerRect.top + (styleSource.y / 100) * videoRect.height;
    captionOverlay.style.left = `${left}px`;
    captionOverlay.style.top = `${top}px`;
    captionOverlay.style.right = 'auto';
    captionOverlay.style.bottom = 'auto';
    captionOverlay.style.transform = `translate(-50%, -50%) scale(${getZoomLevel()})`;
    captionOverlay.classList.remove('hidden-state');
  }

  async function importSubtitleFile(file: File): Promise<void> {
    const segments = parseSrtText(await file.text(), getCurrentCaptionStyle);
    if (!segments.length) {
      alert('No valid subtitle cues were found in this file.');
      return;
    }
    const targetTrack = ensureCaptionTrack();
    setCaptionSegments(cloneCaptionSegments(segments));
    targetTrack.segments = cloneCaptionSegments(segments);
    setCaptionText(segments[0].text);
    setCurrentCaptionStyle(segments[0].style);
    updateCaptions();
    renderTimelineRows();
    pushState();
    renderToolControls();
  }

  function exportSubtitleFile(): void {
    const captionSegments = getCaptionSegments();
    const captionText = getCaptionText();
    if (!captionSegments.length && !captionText.trim()) {
      alert('Add subtitle content before exporting a subtitle file.');
      return;
    }
    const segments = captionSegments.length > 0 ? captionSegments : [{
      id: 1,
      start: 0,
      end: Math.max(3, getDuration() || 3),
      text: captionText,
      style: getCurrentCaptionStyle(),
    }];
    const url = URL.createObjectURL(new Blob([buildSrtFromSegments(segments)], { type: 'text/plain;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'captions.srt';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  return {
    ensureCaptionTrack,
    syncCurrentCaptionTrack,
    applyActiveCaptionEdits,
    getActiveCaption,
    getCurrentCaptionStyle,
    updateCaptions,
    importSubtitleFile,
    exportSubtitleFile,
  };
}
