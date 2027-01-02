import { createAudioTrackPlayback } from './audio-tracks';
import { createEditorControls } from './controls';
import { createVideoEditorPanels } from './panels';
import { createVideoEditorToolRenderer } from './tool-renderer';
import { resetEditor as resetEditorController } from './media';
import type {
  AudioTrack,
  BlendMode,
  CaptionTrack,
  ClipTransition,
  MaskItem,
  MaskType,
  TimedCaption,
  VideoEditorState,
  VideoFilters,
  VideoTab,
} from './types';

export interface VideoEditorToolState {
  filters: VideoFilters;
  volume: number;
  audioTracks: AudioTrack[];
  captionTracks: CaptionTrack[];
  captionSegments: TimedCaption[];
  captionText: string;
  activeCaptionTrackId: number | null;
  captionSize: number;
  captionWeight: string;
  captionBg: string;
  captionShadow: boolean;
  captionX: number;
  captionY: number;
  currentTime: number;
  duration: number;
  rotation: number;
  flipH: boolean;
  flipV: boolean;
  previewQuality: VideoEditorState['previewQuality'];
  activeMaskTool: MaskType;
  masks: MaskItem[];
  cubeLut: VideoEditorState['cubeLut'];
  activeTransition: ClipTransition;
  activeBlendMode: BlendMode;
  exportResolution: '720p' | '1080p' | '4k';
  exportFps: 24 | 30 | 60;
  exportFormat: 'webm' | 'mp4';
  exportBitrate: number;
  setTrimStart: (value: number) => void;
  setTrimEnd: (value: number) => void;
  setPlaybackRate: (value: number) => void;
  setViewportZoom: (value: { zoomLevel: number; panX: number; panY: number; isDragging: boolean; startX: number; startY: number }) => void;
  setVolume: (value: number) => void;
  setAudioTracks: (value: AudioTrack[]) => void;
  setCaptionTracks: (value: CaptionTrack[]) => void;
  setCaptionSegments: (value: TimedCaption[]) => void;
  setCaptionText: (value: string) => void;
  setActiveCaptionTrackId: (value: number | null) => void;
  setCaptionSize: (value: number) => void;
  setCaptionWeight: (value: string) => void;
  setCaptionBg: (value: string) => void;
  setCaptionShadow: (value: boolean) => void;
  setCaptionX: (value: number) => void;
  setCaptionY: (value: number) => void;
  setRotation: (value: number) => void;
  setFlipH: (value: boolean) => void;
  setFlipV: (value: boolean) => void;
  setPreviewQuality: (value: VideoEditorState['previewQuality']) => void;
  setActiveMaskTool: (value: MaskType) => void;
  setMasks: (value: MaskItem[]) => void;
  setPendingMask: (value: MaskItem | null) => void;
  setCubeLut: (value: VideoEditorState['cubeLut']) => void;
  setActiveTransition: (value: ClipTransition) => void;
  setActiveBlendMode: (value: BlendMode) => void;
  setExportResolution: (value: '720p' | '1080p' | '4k') => void;
  setExportFps: (value: 24 | 30 | 60) => void;
  setExportFormat: (value: 'webm' | 'mp4') => void;
  setExportBitrate: (value: number) => void;
}

export interface VideoEditorToolActions {
  applyCubeLut: () => void;
  setAspectRatio: (value: VideoEditorState['aspectRatio']) => void;
  updateTransforms: () => void;
  getCurrentCaptionStyle: () => { size: number; weight: string; background: string; shadow: boolean; x: number; y: number };
  ensureCaptionTrack: () => CaptionTrack;
  syncCurrentCaptionTrack: () => void;
  applyActiveCaptionEdits: (updateText?: boolean, updateStyle?: boolean) => void;
  importSubtitleFile: (file: File) => Promise<void>;
  exportSubtitleFile: () => void;
  pushState: () => void;
  renderToolControls: () => void;
  applyVideoFilters: () => void;
  applyMaskOverlay: () => void;
  updateCaptions: () => void;
}

export interface VideoEditorToolRuntimeOptions {
  toolContainer: HTMLElement;
  videoElement: HTMLVideoElement;
  volumeSlider: HTMLInputElement;
  getActiveTab: () => VideoTab;
  getIsVideoReady: () => boolean;
  getRenderProgress: () => number;
  getIsRendering: () => boolean;
  getTrimStart: () => number;
  getTrimEnd: () => number;
  getPlaybackRate: () => number;
  getProjectHistory: () => { historyIndex: number; history: unknown[] };
  getClipSegments: () => VideoEditorState['clipSegments'];
  getAspectRatio: () => VideoEditorState['aspectRatio'];
  setPlaybackCurve: (value: VideoEditorState['playbackCurve']) => void;
  setClipSegments: (value: VideoEditorState['clipSegments']) => void;
  setTrimStart: (value: number) => void;
  setTrimEnd: (value: number) => void;
  setPlaybackRate: (value: number) => void;
  updateTrimMarkers: () => void;
  renderTimelineRows: () => void;
  getDuration: () => number;
  state: VideoEditorToolState;
  actions: VideoEditorToolActions;
  startVideoExport: () => Promise<void>;
  cancelVideoExport: () => void;
  exportProjectFile: () => void;
  importProjectFile: () => Promise<void>;
}

export function createVideoEditorToolRuntime(options: VideoEditorToolRuntimeOptions) {
  const { state, actions, toolContainer, videoElement, volumeSlider } = options;
  const controls = createEditorControls({
    pushState: actions.pushState,
    renderToolControls: actions.renderToolControls,
    applyVideoFilters: actions.applyVideoFilters,
    filters: state.filters,
  });
  const audioPlayback = createAudioTrackPlayback({
    video: videoElement,
    getTracks: () => state.audioTracks,
    getMasterVolume: () => state.volume,
  });

  function resetEditor() {
    resetEditorController({
      videoElement,
      duration: options.getDuration(),
      setTrimStart: state.setTrimStart,
      setTrimEnd: state.setTrimEnd,
      setPlaybackRate: state.setPlaybackRate,
      setVolume: state.setVolume,
      setAspectRatio: actions.setAspectRatio,
      setRotation: state.setRotation,
      setFlipH: state.setFlipH,
      setFlipV: state.setFlipV,
      setPreviewQuality: state.setPreviewQuality,
      setCaptionText: state.setCaptionText,
      setCaptionSegments: state.setCaptionSegments,
      setAudioTracks: state.setAudioTracks,
      setCaptionTracks: state.setCaptionTracks,
      setActiveCaptionTrackId: state.setActiveCaptionTrackId,
      setCaptionSize: state.setCaptionSize,
      setCaptionWeight: state.setCaptionWeight,
      setCaptionBg: state.setCaptionBg,
      setCaptionShadow: state.setCaptionShadow,
      setCaptionX: state.setCaptionX,
      setCaptionY: state.setCaptionY,
      setActiveTransition: state.setActiveTransition,
      setActiveBlendMode: state.setActiveBlendMode,
      setMasks: state.setMasks,
      setPendingMask: state.setPendingMask,
      setPlaybackCurve: options.setPlaybackCurve,
      setCubeLut: state.setCubeLut,
      setFilters: (next) => Object.assign(state.filters, next),
      setClipSegments: options.setClipSegments,
      setViewportZoom: state.setViewportZoom,
      pushState: actions.pushState,
      renderToolControls: actions.renderToolControls,
      updateTransforms: actions.updateTransforms,
      updateCaptions: actions.updateCaptions,
      updateTrimMarkers: options.updateTrimMarkers,
      applyMaskOverlay: actions.applyMaskOverlay,
      applyVideoFilters: actions.applyVideoFilters,
      volumeSlider,
    });
  }

  const panels = createVideoEditorPanels({
    toolContainer,
    filters: state.filters,
    volume: state.volume,
    getVolume: () => state.volume,
    setVolume: (value) => {
      state.setVolume(value);
      videoElement.volume = value;
      volumeSlider.value = String(value);
    },
    audioTracks: state.audioTracks,
    getAudioTracks: () => state.audioTracks,
    setAudioTracks: (tracks) => {
      state.setAudioTracks(tracks);
      audioPlayback.sync();
    },
    syncAudioTracks: audioPlayback.sync,
    captionTracks: state.captionTracks,
    getCaptionTracks: () => state.captionTracks,
    setCaptionTracks: state.setCaptionTracks,
    captionSegments: state.captionSegments,
    getCaptionSegments: () => state.captionSegments,
    setCaptionSegments: state.setCaptionSegments,
    captionText: state.captionText,
    getCaptionText: () => state.captionText,
    setCaptionText: state.setCaptionText,
    activeCaptionTrackId: state.activeCaptionTrackId,
    getActiveCaptionTrackId: () => state.activeCaptionTrackId,
    setActiveCaptionTrackId: state.setActiveCaptionTrackId,
    captionSize: state.captionSize,
    getCaptionSize: () => state.captionSize,
    setCaptionSize: state.setCaptionSize,
    captionWeight: state.captionWeight,
    getCaptionWeight: () => state.captionWeight,
    setCaptionWeight: state.setCaptionWeight,
    captionBg: state.captionBg,
    getCaptionBg: () => state.captionBg,
    setCaptionBg: state.setCaptionBg,
    captionShadow: state.captionShadow,
    getCaptionShadow: () => state.captionShadow,
    setCaptionShadow: state.setCaptionShadow,
    setCaptionX: state.setCaptionX,
    setCaptionY: state.setCaptionY,
    currentTime: state.currentTime,
    getCurrentTime: () => state.currentTime,
    duration: state.duration,
    getDuration: () => state.duration,
    rotation: state.rotation,
    getRotation: () => state.rotation,
    setRotation: state.setRotation,
    flipH: state.flipH,
    getFlipH: () => state.flipH,
    setFlipH: state.setFlipH,
    flipV: state.flipV,
    getFlipV: () => state.flipV,
    setFlipV: state.setFlipV,
    setPreviewQuality: state.setPreviewQuality,
    activeMaskTool: state.activeMaskTool,
    getActiveMaskTool: () => state.activeMaskTool,
    setActiveMaskTool: state.setActiveMaskTool,
    masks: state.masks,
    getMasks: () => state.masks,
    setMasks: state.setMasks,
    setPendingMask: state.setPendingMask,
    cubeLut: state.cubeLut,
    getCubeLut: () => state.cubeLut,
    setCubeLut: state.setCubeLut,
    applyCubeLut: actions.applyCubeLut,
    setAspectRatio: actions.setAspectRatio,
    updateTransforms: actions.updateTransforms,
    getCurrentCaptionStyle: actions.getCurrentCaptionStyle,
    ensureCaptionTrack: actions.ensureCaptionTrack,
    syncCurrentCaptionTrack: actions.syncCurrentCaptionTrack,
    applyActiveCaptionEdits: actions.applyActiveCaptionEdits,
    importSubtitleFile: actions.importSubtitleFile,
    exportSubtitleFile: actions.exportSubtitleFile,
    pushState: actions.pushState,
    renderToolControls: actions.renderToolControls,
    applyVideoFilters: actions.applyVideoFilters,
    applyMaskOverlay: actions.applyMaskOverlay,
    updateCaptions: actions.updateCaptions,
    videoElement,
    volumeSlider,
    activeTransition: state.activeTransition,
    setActiveTransition: state.setActiveTransition,
    activeBlendMode: state.activeBlendMode,
    setActiveBlendMode: state.setActiveBlendMode,
    exportResolution: state.exportResolution,
    exportFps: state.exportFps,
    exportFormat: state.exportFormat,
    exportBitrate: state.exportBitrate,
    setExportResolution: state.setExportResolution,
    setExportFps: state.setExportFps,
    setExportFormat: state.setExportFormat,
    setExportBitrate: state.setExportBitrate,
    ...controls,
  });

  const renderer = createVideoEditorToolRenderer({
    toolContainer,
    videoElement,
    getState: () => ({
      isVideoReady: options.getIsVideoReady(),
      activeTab: options.getActiveTab(),
      renderProgress: options.getRenderProgress(),
      isRendering: options.getIsRendering(),
      trimStart: options.getTrimStart(),
      trimEnd: options.getTrimEnd(),
      duration: state.duration,
      playbackRate: options.getPlaybackRate(),
      activeTransition: state.activeTransition,
      currentTime: state.currentTime,
      clipSegments: options.getClipSegments(),
      exportResolution: state.exportResolution,
      exportFps: state.exportFps,
      exportFormat: state.exportFormat,
      exportBitrate: state.exportBitrate,
      activeBlendMode: state.activeBlendMode,
      aspectRatio: options.getAspectRatio(),
      captionCount: state.captionSegments.length,
      historyIndex: options.getProjectHistory().historyIndex,
      historyLength: options.getProjectHistory().history.length,
    }),
    editorPanels: panels,
    controls: {
      createSliderControl: controls.createSliderControl,
      createSelectDropdown: controls.createSelectDropdown,
      createPresetButton: controls.createPresetButton,
    },
    setTrimStart: options.setTrimStart,
    setTrimEnd: options.setTrimEnd,
    setPlaybackRate: options.setPlaybackRate,
    setActiveTransition: state.setActiveTransition,
    setActiveBlendMode: state.setActiveBlendMode,
    setExportResolution: state.setExportResolution,
    setExportFps: state.setExportFps,
    setExportFormat: state.setExportFormat,
    setExportBitrate: state.setExportBitrate,
    pushState: actions.pushState,
    updateTrimMarkers: options.updateTrimMarkers,
    updateCaptions: actions.updateCaptions,
    applyVideoFilters: actions.applyVideoFilters,
    renderTimelineRows: options.renderTimelineRows,
    startVideoExport: options.startVideoExport,
    cancelVideoExport: options.cancelVideoExport,
    exportProjectFile: options.exportProjectFile,
    importProjectFile: options.importProjectFile,
  });

  return { panels, renderer, syncAudioTracks: audioPlayback.sync, resetEditor };
}
