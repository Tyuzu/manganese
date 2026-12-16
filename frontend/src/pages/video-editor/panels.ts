import type {
  AudioTrack,
  CaptionStyle,
  CaptionTrack,
  MaskItem,
  MaskType,
  TimedCaption,
  VideoEditorState,
  VideoFilters,
} from './types';
import { cloneCaptionSegments } from './utils';
import { parseCubeLut } from './rendering';
import { fileToDataUrl } from './storage';
import { button, div, input, label, p, span } from '../../components/ui/dom';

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
  createPresetButton: (
    name: string,
    onClick: () => void,
  ) => HTMLButtonElement;
  createThumbnailPresetCard: (
    name: string,
    presetValues: Partial<VideoFilters>,
    icon: string,
  ) => HTMLElement;
};

type FilterPresetConfig = {
  name: string;
  icon: string;
  values: Partial<VideoFilters>;
};

const FILTER_PRESETS: FilterPresetConfig[] = [
  {
    name: 'Normal',
    icon: '✨',
    values: {
      exposure: 100,
      brightness: 100,
      contrast: 100,
      saturate: 100,
      temperature: 0,
      tint: 0,
      highlights: 100,
      shadows: 100,
      blur: 0,
      sharpen: 0,
      grayscale: 0,
      sepia: 0,
      vignette: 0,
      filmGrain: 0,
      fade: 0,
    },
  },
  {
    name: 'Cinematic',
    icon: '🎬',
    values: {
      exposure: 105,
      brightness: 90,
      contrast: 130,
      saturate: 115,
      temperature: -10,
      tint: 5,
      highlights: 90,
      shadows: 110,
      blur: 0,
      sharpen: 10,
      grayscale: 0,
      sepia: 0,
      vignette: 20,
      filmGrain: 15,
      fade: 5,
    },
  },
  {
    name: 'Mono Noir',
    icon: '🎞️',
    values: {
      exposure: 100,
      brightness: 105,
      contrast: 140,
      saturate: 0,
      temperature: 0,
      tint: 0,
      highlights: 100,
      shadows: 90,
      blur: 0,
      sharpen: 15,
      grayscale: 100,
      sepia: 0,
      vignette: 30,
      filmGrain: 25,
      fade: 10,
    },
  },
  {
    name: 'Warm Vintage',
    icon: '🌅',
    values: {
      exposure: 100,
      brightness: 105,
      contrast: 105,
      saturate: 120,
      temperature: 25,
      tint: 10,
      highlights: 105,
      shadows: 95,
      blur: 0,
      sharpen: 0,
      grayscale: 0,
      sepia: 25,
      vignette: 25,
      filmGrain: 20,
      fade: 15,
    },
  },
];

const ASPECT_RATIOS: Array<{ label: string; value: VideoEditorState['aspectRatio'] }> = [
  { label: '16:9 Widescreen', value: '16:9' },
  { label: '9:16 Vertical / Reels', value: '9:16' },
  { label: '1:1 Square', value: '1:1' },
  { label: '4:5 Social Feed', value: '4:5' },
];

const PREVIEW_QUALITIES: Array<{ label: string; value: VideoEditorState['previewQuality'] }> = [
  { label: 'Full 100%', value: '1' },
  { label: 'Half 50%', value: '0.5' },
  { label: 'Quarter 25%', value: '0.25' },
];

const MASK_TOOLS: Array<{ label: string; tool: MaskType }> = [
  { label: 'Circle', tool: 'circle' },
  { label: 'Rectangle', tool: 'rect' },
  { label: 'Freehand', tool: 'freehand' },
];

const FONT_WEIGHTS = ['400', '500', '600', '700', '800', '900'];

const CAPTION_BACKGROUNDS = [
  'transparent',
  'rgba(0,0,0,0.4)',
  'rgba(0,0,0,0.6)',
  'rgba(0,0,0,0.8)',
  'rgba(255,255,255,0.6)',
];

function createEntityId(): number {
  return Date.now() + Math.floor(Math.random() * 1000);
}

function pickFile(accept: string, onPick: (file: File) => void | Promise<void>) {
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = accept;
  picker.onchange = async () => {
    const file = picker.files?.[0];
    if (file) {
      await onPick(file);
    }
  };
  picker.click();
}

export function createVideoEditorPanels(deps: VideoEditorPanelsDeps) {
  const {
    toolContainer,
    filters,
    setVolume,
    setAudioTracks,
    syncAudioTracks,
    setCaptionTracks,
    setCaptionSegments,
    setCaptionText,
    setActiveCaptionTrackId,
    setCaptionSize,
    setCaptionWeight,
    setCaptionBg,
    setCaptionShadow,
    setCaptionX,
    setCaptionY,
    setRotation,
    setFlipH,
    setFlipV,
    setPreviewQuality,
    setActiveMaskTool,
    setMasks,
    setPendingMask,
    setCubeLut,
    applyCubeLut,
    setAspectRatio,
    updateTransforms,
    getCurrentCaptionStyle,
    ensureCaptionTrack,
    syncCurrentCaptionTrack,
    applyActiveCaptionEdits,
    importSubtitleFile,
    exportSubtitleFile,
    pushState,
    renderToolControls,
    applyVideoFilters,
    applyMaskOverlay,
    updateCaptions,
    videoElement,
    volumeSlider,
    createSliderControl,
    createSelectDropdown,
    createPresetButton,
    createThumbnailPresetCard,
  } = deps;

  function commit({ rerender = false } = {}) {
    pushState();
    if (rerender) {
      renderToolControls();
    }
  }

  function createFeedbackBanner(className = 'panel-feedback') {
    const el = p({ className, role: 'status', 'aria-live': 'polite' });
    const setMessage = (message: string, isError = false) => {
      el.textContent = message;
      el.classList.toggle('is-error', isError);
    };
    return { el, setMessage };
  }

  function renderFiltersTab() {
    const presetGrid = div(
      { className: 'preset-grid' },
      ...FILTER_PRESETS.map((preset) =>
        createThumbnailPresetCard(preset.name, preset.values, preset.icon),
      ),
    );

    const updateFilter = <K extends keyof VideoFilters>(
      key: K,
      value: VideoFilters[K],
    ) => {
      filters[key] = value;
      applyVideoFilters();
    };

    toolContainer.append(
      p({ className: 'section-title' }, 'One-Click Filter Presets'),
      presetGrid,
      p({ className: 'section-title mt-lg' }, 'Basic Adjustments'),
      createSliderControl('Exposure', filters.exposure, 0, 200, (v) =>
        updateFilter('exposure', v),
      ),
      createSliderControl('Brightness', filters.brightness, 0, 200, (v) =>
        updateFilter('brightness', v),
      ),
      createSliderControl('Contrast', filters.contrast, 0, 200, (v) =>
        updateFilter('contrast', v),
      ),
      createSliderControl('Saturation', filters.saturate, 0, 200, (v) =>
        updateFilter('saturate', v),
      ),
      createSliderControl('Temperature', filters.temperature, -50, 50, (v) =>
        updateFilter('temperature', v),
      ),
      createSliderControl('Tint', filters.tint, -50, 50, (v) =>
        updateFilter('tint', v),
      ),
      createSliderControl('Highlights', filters.highlights, 0, 200, (v) =>
        updateFilter('highlights', v),
      ),
      createSliderControl('Shadows', filters.shadows, 0, 200, (v) =>
        updateFilter('shadows', v),
      ),
      p({ className: 'section-title mt-lg' }, 'Creative Effects'),
      createSliderControl('Blur (px)', filters.blur, 0, 20, (v) =>
        updateFilter('blur', v),
      ),
      createSliderControl('Sharpen', filters.sharpen, 0, 100, (v) =>
        updateFilter('sharpen', v),
      ),
      createSliderControl('Grayscale (%)', filters.grayscale, 0, 100, (v) =>
        updateFilter('grayscale', v),
      ),
      createSliderControl('Sepia (%)', filters.sepia, 0, 100, (v) =>
        updateFilter('sepia', v),
      ),
      createSliderControl('Vignette', filters.vignette, 0, 100, (v) =>
        updateFilter('vignette', v),
      ),
      createSliderControl('Film Grain', filters.filmGrain, 0, 100, (v) =>
        updateFilter('filmGrain', v),
      ),
      createSliderControl('Fade', filters.fade, 0, 100, (v) =>
        updateFilter('fade', v),
      ),
      p(
        { className: 'helper-text' },
        'Some creative effects are stored as settings but need dedicated shader or canvas implementations for accurate rendering.',
      ),
    );
  }

  function renderTransformTab() {
    const lutFeedback = createFeedbackBanner('lut-feedback helper-text');

    const ratioGrid = div(
      { className: 'transform-grid' },
      ...ASPECT_RATIOS.map((item) =>
        createPresetButton(item.label, () => {
          setAspectRatio(item.value);
          commit();
        }),
      ),
    );

    const transformGrid = div(
      { className: 'transform-grid mt-sm' },
      createPresetButton('Rotate 90°', () => {
        setRotation((deps.getRotation() + 90) % 360);
        updateTransforms();
        commit();
      }),
      createPresetButton('Flip Horizontal', () => {
        setFlipH(!deps.getFlipH());
        updateTransforms();
        commit();
      }),
      createPresetButton('Flip Vertical', () => {
        setFlipV(!deps.getFlipV());
        updateTransforms();
        commit();
      }),
      createPresetButton('Reset Transforms', () => {
        setRotation(0);
        setFlipH(false);
        setFlipV(false);
        updateTransforms();
        commit();
      }),
    );

    const maskToolGrid = div(
      { className: 'mask-tool-grid' },
      ...MASK_TOOLS.map((item) =>
        createPresetButton(item.label, () => {
          setActiveMaskTool(item.tool);
          commit({ rerender: true });
        }),
      ),
    );

    const lutUploadButton = createPresetButton('Import .cube LUT', () => {
      pickFile('.cube,text/plain', async (file) => {
        const parsed = parseCubeLut(await file.text());
        if (!parsed) {
          lutFeedback.setMessage(
            'Could not parse a valid 3D LUT. Check the .cube file size and RGB data.',
            true,
          );
          return;
        }
        setCubeLut(parsed);
        applyCubeLut();
        commit({ rerender: true });
      });
    });

    const lutStatus = deps.getCubeLut()
      ? div({ className: 'helper-text-light' }, `Loaded LUT: ${deps.getCubeLut()!.size}³`)
      : div({ className: 'helper-text' }, 'No LUT loaded');

    toolContainer.append(
      p({ className: 'section-title' }, 'Aspect Ratio Presets'),
      ratioGrid,
      p({ className: 'section-title mt-lg' }, 'Rotation & Mirroring'),
      transformGrid,
      p({ className: 'section-title mt-lg' }, 'Shape Masks'),
      p(
        { className: 'helper-text' },
        `Selected shape: ${deps.getActiveMaskTool()}`,
      ),
      maskToolGrid,
      div(
        { className: 'button-pair-grid' },
        createPresetButton('Add Mask', () => {
          const newMask: MaskItem = {
            id: createEntityId(),
            type: deps.getActiveMaskTool(),
            x: 50,
            y: 50,
            width: 45,
            height: 45,
            radius: 28,
            feather: 14,
            opacity: 0.45,
            blur: 0,
            color: '#a78bfa',
            points: [
              { x: 25, y: 20 },
              { x: 72, y: 20 },
              { x: 72, y: 72 },
              { x: 25, y: 72 },
            ],
          };
          setMasks([...deps.getMasks(), newMask]);
          setPendingMask(null);
          applyMaskOverlay();
          commit();
        }),
        createPresetButton('Clear Masks', () => {
          setMasks([]);
          setPendingMask(null);
          applyMaskOverlay();
          commit();
        }),
      ),
      p({ className: 'section-title mt-lg' }, '3D LUT Grade'),
      lutUploadButton,
      lutStatus,
      lutFeedback.el,
      p({ className: 'section-title mt-lg' }, 'Preview Quality'),
      div(
        { className: 'quality-grid' },
        ...PREVIEW_QUALITIES.map((item) =>
          createPresetButton(item.label, () => {
            setPreviewQuality(item.value);
            commit();
          }),
        ),
      ),
      p(
        { className: 'helper-text' },
        'The imported LUT applies a color-matrix approximation from its RGB corner values. Reduced preview scales the render surface down and pixel-upscales it; source decode and export resolution are unchanged.',
      ),
    );
  }

  function renderAudioTab() {
    const applyMasterVolume = (nextVolume: number, { rerender = false } = {}) => {
      const clamped = Math.max(0, Math.min(1, nextVolume));
      setVolume(clamped);
      videoElement.volume = clamped;
      volumeSlider.value = String(clamped);
      syncAudioTracks();
      if (rerender) {
        commit({ rerender: true });
      }
    };

    const addAudioTrack = () => {
      pickFile('audio/*,video/*', async (file) => {
        const dataUrl = await fileToDataUrl(file);
        const nextTrack: AudioTrack = {
          id: createEntityId(),
          label: file.name.replace(/\.[^.]+$/, ''),
          fileName: file.name,
          dataUrl,
          volume: 1,
          trimStart: 0,
          trimEnd: deps.getDuration() || 0,
          enabled: true,
        };
        setAudioTracks([...deps.getAudioTracks(), nextTrack]);
        syncAudioTracks();
        commit({ rerender: true });
      });
    };

    const trackList = div(
      { className: 'audio-track-list' },
      ...deps.getAudioTracks().map((track) =>
        div(
          { className: 'audio-track-card' },
          div(
            { className: 'audio-track-header' },
            span({ className: 'audio-track-label' }, track.label),
            button(
              {
                type: 'button',
                className: 'editor-preset-btn audio-track-toggle-btn',
                onclick: () => {
                  setAudioTracks(deps.getAudioTracks().map((item) =>
                    item.id === track.id ? { ...item, enabled: !item.enabled } : item,
                  ));
                  syncAudioTracks();
                  commit({ rerender: true });
                },
              },
              track.enabled ? 'Mute' : 'Enable',
            ),
            button(
              {
                type: 'button',
                className: 'remove-track-btn',
                onclick: () => {
                  setAudioTracks(deps.getAudioTracks().filter((item) => item.id !== track.id));
                  syncAudioTracks();
                  commit({ rerender: true });
                },
              },
              'Remove',
            ),
          ),
          createSliderControl('Level (%)', track.volume * 100, 0, 200, (value) => {
            const clampedLevel = Math.max(0, Math.min(2, value / 100));
            setAudioTracks(
              deps.getAudioTracks().map((item) =>
                item.id === track.id ? { ...item, volume: clampedLevel } : item,
              ),
            );
            syncAudioTracks();
            commit();
          }),
        ),
      ),
    );

    toolContainer.append(
      p({ className: 'section-title' }, 'Master Audio Controls'),
      createSliderControl('Volume (%)', deps.getVolume() * 100, 0, 100, (value) =>
        applyMasterVolume(value / 100),
      ),
      div(
        { className: 'button-pair-grid' },
        createPresetButton('Mute Audio', () =>
          applyMasterVolume(0, { rerender: true }),
        ),
        createPresetButton('Full Volume', () =>
          applyMasterVolume(1, { rerender: true }),
        ),
      ),
      div(
        { className: 'audio-layers-section' },
        p({ className: 'section-title' }, 'Audio Layers'),
        createPresetButton('Add Audio Track', addAudioTrack),
        deps.getAudioTracks().length ? trackList : null,
      ),
    );
  }

  function renderCaptionsTab() {
    const captionFeedback = createFeedbackBanner('caption-feedback helper-text');

    let currentTracks = deps.getCaptionTracks();
    if (currentTracks.length === 0) {
      currentTracks = [
        {
          id: createEntityId(),
          label: 'Primary Captions',
          color: '#a78bfa',
          enabled: true,
          segments: cloneCaptionSegments(deps.getCaptionSegments()),
        },
      ];
      setCaptionTracks(currentTracks);
    }

    const activeTrack =
      currentTracks.find((track) => track.id === deps.getActiveCaptionTrackId()) ??
      currentTracks[0];

    if (activeTrack && activeTrack.id !== deps.getActiveCaptionTrackId()) {
      setActiveCaptionTrackId(activeTrack.id);
      setCaptionSegments(cloneCaptionSegments(activeTrack.segments));
    }

    const textInput = input({
      type: 'text',
      placeholder: 'Subtitle / caption text...',
      value: deps.getCaptionText(),
      className: 'caption-text-input',
      oninput: (event: Event) => {
        setCaptionText((event.target as HTMLInputElement).value);
        applyActiveCaptionEdits(true, false);
        updateCaptions();
      },
      onchange: () => {
        syncCurrentCaptionTrack();
        commit();
      },
    });

    const weightDropdown = createSelectDropdown(
      FONT_WEIGHTS,
      deps.getCaptionWeight(),
      (value) => {
        setCaptionWeight(value);
        applyActiveCaptionEdits(false, true);
        updateCaptions();
        commit();
      },
    );

    const backgroundDropdown = createSelectDropdown(
      CAPTION_BACKGROUNDS,
      deps.getCaptionBg(),
      (value) => {
        setCaptionBg(value);
        applyActiveCaptionEdits(false, true);
        updateCaptions();
        commit();
      },
    );

    const trackDropdown = createSelectDropdown(
      currentTracks.map((track) => track.label),
      activeTrack?.label ?? 'Primary Captions',
      (value) => {
        const chosenTrack = currentTracks.find((track) => track.label === value);
        if (!chosenTrack) return;
        setActiveCaptionTrackId(chosenTrack.id);
        setCaptionSegments(cloneCaptionSegments(chosenTrack.segments));
        setCaptionText(chosenTrack.segments[0]?.text ?? deps.getCaptionText());
        updateCaptions();
        renderToolControls();
      },
    );

    toolContainer.append(
      p({ className: 'section-title' }, 'Timed Subtitles & Overlay Text'),
      div(
        { className: 'caption-container' },
        div(
          { className: 'caption-field-group' },
          label({ className: 'caption-label' }, 'Active Caption Track'),
          trackDropdown,
        ),
        div(
          { className: 'button-pair-grid' },
          createPresetButton('New Track', () => {
            const nextId = createEntityId();
            const newTrack: CaptionTrack = {
              id: nextId,
              label: `Captions ${currentTracks.length + 1}`,
              color: '#c084fc',
              enabled: true,
              segments: [],
            };
            setCaptionTracks([...currentTracks, newTrack]);
            setActiveCaptionTrackId(nextId);
            setCaptionSegments([]);
            setCaptionText('');
            updateCaptions();
            commit({ rerender: true });
          }),
          createPresetButton('Remove Track', () => {
            if (currentTracks.length <= 1) {
              const cleared = currentTracks.map((track) => ({
                ...track,
                segments: [],
              }));
              setCaptionTracks(cleared);
              setCaptionSegments([]);
              setCaptionText('');
              updateCaptions();
              commit({ rerender: true });
              return;
            }
            const nextTracks = currentTracks.filter(
              (track) => track.id !== activeTrack.id,
            );
            setCaptionTracks(nextTracks);
            setActiveCaptionTrackId(nextTracks[0].id);
            setCaptionSegments(cloneCaptionSegments(nextTracks[0].segments));
            setCaptionText(nextTracks[0].segments[0]?.text ?? '');
            updateCaptions();
            commit({ rerender: true });
          }),
        ),
        div(
          {},
          label({ className: 'caption-label' }, 'Caption Content'),
          textInput,
        ),
        createSliderControl('Font Size (px)', deps.getCaptionSize(), 12, 64, (value) => {
          setCaptionSize(value);
          applyActiveCaptionEdits(false, true);
          updateCaptions();
        }),
        div(
          { className: 'caption-field-group' },
          label({ className: 'caption-label' }, 'Font Weight'),
          weightDropdown,
        ),
        div(
          { className: 'caption-field-group' },
          label({ className: 'caption-label' }, 'Caption Background'),
          backgroundDropdown,
        ),
        div(
          { className: 'button-pair-grid' },
          createPresetButton('Toggle Shadow', () => {
            setCaptionShadow(!deps.getCaptionShadow());
            applyActiveCaptionEdits(false, true);
            updateCaptions();
            commit();
          }),
          createPresetButton('Center Position', () => {
            setCaptionX(50);
            setCaptionY(85);
            applyActiveCaptionEdits(false, true);
            updateCaptions();
            commit();
          }),
        ),
        div(
          { className: 'button-pair-grid' },
          createPresetButton('Add Timed Cue', () => {
            const start = Math.max(0, deps.getCurrentTime());
            const duration = deps.getDuration();
            const end = Math.min(duration || start + 3, start + 3);
            if (end <= start) {
              captionFeedback.setMessage(
                'Move the playhead earlier to create a timed cue.',
                true,
              );
              return;
            }
            const track = ensureCaptionTrack();
            const nextId =
              Math.max(0, ...track.segments.map((segment) => segment.id)) + 1;
            const cue: TimedCaption = {
              id: nextId,
              start,
              end,
              text: deps.getCaptionText() || 'New caption',
              style: getCurrentCaptionStyle(),
            };
            const nextSegments = [...track.segments, cue].sort(
              (a, b) => a.start - b.start,
            );
            track.segments = nextSegments;
            setCaptionSegments(cloneCaptionSegments(nextSegments));
            captionFeedback.setMessage(
              `Added cue (${start.toFixed(1)}s – ${end.toFixed(1)}s)`,
            );
            updateCaptions();
            commit({ rerender: true });
          }),
          createPresetButton('Clear Cues', () => {
            const track = ensureCaptionTrack();
            track.segments = [];
            setCaptionSegments([]);
            setCaptionText('');
            captionFeedback.setMessage('Cleared all cues on this track');
            updateCaptions();
            commit({ rerender: true });
          }),
        ),
        div(
          { className: 'button-pair-grid' },
          createPresetButton('Import SRT/VTT', () => {
            pickFile('.srt,.vtt,text/plain', async (file) => {
              await importSubtitleFile(file);
            });
          }),
          createPresetButton('Export .SRT', exportSubtitleFile),
        ),
        captionFeedback.el,
      ),
    );
  }

  return {
    renderFiltersTab,
    renderTransformTab,
    renderAudioTab,
    renderCaptionsTab,
  };
}