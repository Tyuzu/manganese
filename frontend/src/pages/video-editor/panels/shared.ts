import type {
  AudioTrack,
  CaptionStyle,
  CaptionTrack,
  MaskItem,
  MaskType,
  TimedCaption,
  VideoEditorState,
  VideoFilters,
} from '../types';
import { p } from '../../../components/ui/dom';

export type VideoEditorPanelsDeps = {
  toolContainer: HTMLElement;
  filters: VideoFilters;
  volume: number;
  getVolume: () => number;
  setVolume: (next: number) => void;
  audioTracks: AudioTrack[];
  getAudioTracks: () => AudioTrack[];
  setAudioTracks: (next: AudioTrack[]) => void;
  syncAudioTracks: () => void;
  captionTracks: CaptionTrack[];
  getCaptionTracks: () => CaptionTrack[];
  setCaptionTracks: (next: CaptionTrack[]) => void;
  captionSegments: TimedCaption[];
  getCaptionSegments: () => TimedCaption[];
  setCaptionSegments: (next: TimedCaption[]) => void;
  captionText: string;
  getCaptionText: () => string;
  setCaptionText: (next: string) => void;
  activeCaptionTrackId: number | null;
  getActiveCaptionTrackId: () => number | null;
  setActiveCaptionTrackId: (next: number | null) => void;
  captionSize: number;
  getCaptionSize: () => number;
  setCaptionSize: (next: number) => void;
  captionWeight: string;
  getCaptionWeight: () => string;
  setCaptionWeight: (next: string) => void;
  captionBg: string;
  getCaptionBg: () => string;
  setCaptionBg: (next: string) => void;
  captionShadow: boolean;
  getCaptionShadow: () => boolean;
  setCaptionShadow: (next: boolean) => void;
  setCaptionX: (next: number) => void;
  setCaptionY: (next: number) => void;
  currentTime: number;
  getCurrentTime: () => number;
  duration: number;
  getDuration: () => number;
  rotation: number;
  getRotation: () => number;
  setRotation: (next: number) => void;
  flipH: boolean;
  getFlipH: () => boolean;
  setFlipH: (next: boolean) => void;
  flipV: boolean;
  getFlipV: () => boolean;
  setFlipV: (next: boolean) => void;
  setPreviewQuality: (next: VideoEditorState['previewQuality']) => void;
  activeMaskTool: MaskType;
  getActiveMaskTool: () => MaskType;
  setActiveMaskTool: (next: MaskType) => void;
  masks: MaskItem[];
  getMasks: () => MaskItem[];
  setMasks: (next: MaskItem[]) => void;
  setPendingMask: (next: MaskItem | null) => void;
  cubeLut: VideoEditorState['cubeLut'];
  getCubeLut: () => VideoEditorState['cubeLut'];
  setCubeLut: (next: VideoEditorState['cubeLut']) => void;
  applyCubeLut: () => void;
  setAspectRatio: (next: VideoEditorState['aspectRatio']) => void;
  updateTransforms: () => void;
  getCurrentCaptionStyle: () => CaptionStyle;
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
  videoElement: HTMLVideoElement;
  volumeSlider: HTMLInputElement;
  setActiveTransition: (next: VideoEditorState['transitionType']) => void;
  setActiveBlendMode: (next: VideoEditorState['blendMode']) => void;
  activeTransition: VideoEditorState['transitionType'];
  activeBlendMode: VideoEditorState['blendMode'];
  exportResolution: '720p' | '1080p' | '4k';
  exportFps: 24 | 30 | 60;
  exportFormat: 'webm' | 'mp4';
  exportBitrate: number;
  setExportResolution: (next: '720p' | '1080p' | '4k') => void;
  setExportFps: (next: 24 | 30 | 60) => void;
  setExportFormat: (next: 'webm' | 'mp4') => void;
  setExportBitrate: (next: number) => void;
  createSliderControl: (
    title: string,
    value: number,
    min: number,
    max: number,
    onChange: (value: number) => void,
  ) => HTMLElement;
  createSelectDropdown: (
    options: string[],
    selected: string,
    onChange: (value: string) => void,
  ) => HTMLSelectElement;
  createPresetButton: (name: string, onClick: () => void) => HTMLButtonElement;
  createThumbnailPresetCard: (
    name: string,
    presetValues: Partial<VideoFilters>,
    icon: string,
  ) => HTMLElement;
};

export function createEntityId(): number {
  return Date.now() + Math.floor(Math.random() * 1000);
}

export function pickFile(
  accept: string,
  onPick: (file: File) => void | Promise<void>,
): void {
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = accept;
  picker.onchange = async () => {
    const file = picker.files?.[0];
    if (file) await onPick(file);
  };
  picker.click();
}

export function createFeedbackBanner(className = 'panel-feedback') {
  const el = p({ className, role: 'status', 'aria-live': 'polite' });
  const setMessage = (message: string, isError = false) => {
    el.textContent = message;
    el.classList.toggle('is-error', isError);
  };
  return { el, setMessage };
}

export function commitPanelChange(deps: VideoEditorPanelsDeps, rerender = false): void {
  deps.pushState();
  if (rerender) deps.renderToolControls();
}
