import { createTimelineWidgets } from './player';
import { createCaptionController } from './captions-controller';
import { createTimelineView } from './timeline-view';
import type { AudioTrack, CaptionTrack, TimedCaption } from './types';

export interface VideoTimelineRuntimeDependencies {
  videoElement: HTMLVideoElement;
  videoContainer: HTMLDivElement;
  captionOverlay: HTMLElement;
  getDuration: () => number;
  getTrimStart: () => number;
  getTrimEnd: () => number;
  getAudioTracks: () => AudioTrack[];
  getCaptionTracks: () => CaptionTrack[];
  setCaptionTracks: (tracks: CaptionTrack[]) => void;
  getActiveCaptionTrackId: () => number | null;
  setActiveCaptionTrackId: (id: number | null) => void;
  getCaptionSegments: () => TimedCaption[];
  setCaptionSegments: (segments: TimedCaption[]) => void;
  getCaptionText: () => string;
  setCaptionText: (text: string) => void;
  getCurrentTime: () => number;
  getCaptionStyle: () => {
    size: number;
    weight: string;
    background: string;
    shadow: boolean;
    x: number;
    y: number;
  };
  setCaptionStyle: (style: {
    size: number;
    weight: string;
    background: string;
    shadow: boolean;
    x: number;
    y: number;
  }) => void;
  getZoomLevel: () => number;
  pushState: () => void;
  renderToolControls: () => void;
  onScrubFromClientX: (clientX: number) => void;
}

export function createVideoTimelineRuntime({
  videoElement,
  videoContainer,
  captionOverlay,
  getDuration,
  getTrimStart,
  getTrimEnd,
  getAudioTracks,
  getCaptionTracks,
  setCaptionTracks,
  getActiveCaptionTrackId,
  setActiveCaptionTrackId,
  getCaptionSegments,
  setCaptionSegments,
  getCaptionText,
  setCaptionText,
  getCurrentTime,
  getCaptionStyle,
  setCaptionStyle,
  getZoomLevel,
  pushState,
  renderToolControls,
  onScrubFromClientX,
}: VideoTimelineRuntimeDependencies) {
  let timelineView!: ReturnType<typeof createTimelineView>;
  const widgets = createTimelineWidgets({
    onScrubFromClientX,
  });

  timelineView = createTimelineView({
    videoElement,
    timelineTrackArea: widgets.timelineTrackArea,
    playheadLine: widgets.playheadLine,
    trimStartMarker: widgets.trimStartMarker,
    trimEndMarker: widgets.trimEndMarker,
    trimActiveZone: widgets.trimActiveZone,
    videoTrackSegment: widgets.videoTrackSegment,
    getDuration,
    getTrimStart,
    getTrimEnd,
    getAudioTracks,
    getCaptionTracks,
  });

  const captionController = createCaptionController({
    captionOverlay,
    videoContainer,
    videoElement,
    getCaptionTracks,
    setCaptionTracks,
    getActiveCaptionTrackId,
    setActiveCaptionTrackId,
    getCaptionSegments,
    setCaptionSegments,
    getCaptionText,
    setCaptionText,
    getCurrentTime,
    getDuration,
    getCurrentCaptionStyle: getCaptionStyle,
    setCurrentCaptionStyle: setCaptionStyle,
    getZoomLevel,
    renderTimelineRows: timelineView.renderTimelineRows,
    pushState,
    renderToolControls,
  });

  return {
    ...widgets,
    timelineView,
    captionController,
  };
}
